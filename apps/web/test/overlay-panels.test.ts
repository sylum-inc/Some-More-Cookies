/**
 * The shape of a long overlay, and what it looks like made of.
 *
 * Three rounds of art grading have found the same thing: Settings, the
 * Passport and the survey all stop mid-content with nothing to say they have.
 * Round two blamed the structure — the panel was the scroller *and* carried
 * its own padding, which clamps a sticky fade a whole pad above the cut and
 * drags the close button off the top with the content — and rebuilt it as a
 * frame with the scrolling in a child. Round three found all three still
 * clipping.
 *
 * The structure was not the bug. Sampling the shipped capture of the settings
 * panel down the middle gives rgb(214,202,176) at the last readable row, and
 * the fade that was supposed to mark the cut ended on #d6cbb1 — rgb(214,203,
 * 177). A one-count difference on one channel: a mark that rendered every
 * frame and could not be seen in any of them.
 *
 * So this file checks two different kinds of thing, and both are numbers:
 *
 *   STRUCTURE   the frame, its one scroll region, where the padding lives, and
 *               that the mark at the cut is wired to whether there *is* more.
 *   MATERIAL    that the mark contrasts with the paper it is cutting; that no
 *               rule on these panels is a hairline; that no corner is rounded;
 *               that every type size is a whole number of pixels at every one
 *               of the twenty text scales; that the slider track is a scale
 *               rather than a comb of sixty ticks.
 *
 * None of it is about whether the panels look nice. All of it is about the
 * class of defect that a screenshot has caught three times and no test once.
 *
 * ## What changed when the panels moved into the buffer
 *
 * All five overlays are drawn now (`ui/PixelPanel.tsx`), so half of what this
 * file used to measure is measured somewhere better: the cut, the measure, the
 * rectangles and the palette are all asserted against the real drawing in
 * `pixelPanel.test.ts`, and there is a proof sheet a human looks at. What is
 * left here is the half that only exists once a panel is mounted in a document
 * — the *seam*: that the way out is still first, that every drawn control
 * still has a real element over it with a role and a name, and that the
 * element is over the pixels it stands for rather than near them.
 *
 * The stylesheet block that used to sit at the bottom of this file is gone
 * with the rules it checked. `.sm-panel`, `.sm-overlay`, `.sm-panel-tall`,
 * `.sm-panel-scroll`, the cut mark keyed on `data-more` and the repainted
 * range input were the last three panels' material — the code entry, the
 * terminal and the fireside panel — and those three moved into the buffer with
 * this change. Nothing in `apps/web/src` referenced any of them afterwards
 * (checked, not assumed), so the declarations went and these assertions went
 * with them: a test that a stylesheet contains a rule nobody applies is a test
 * that keeps dead code alive.
 *
 * What the deleted rules were *about* is not gone. The mark at a cut has to
 * contrast with the paper it cuts — `pixelPanel.test.ts` asserts the drawn
 * dither, which is legible at any two colours because it is a pattern; the
 * sliders have to stay real `<input type="range">` elements — asserted below,
 * against the mirrored DOM rather than against a pseudo-element.
 *
 * ## All five panels, on the same table
 *
 * `PANELS` is every drawn overlay in the product, and every generic assertion
 * in this file runs against all of them. That is the point of there being one
 * kit: the code entry and the terminal get the close button in the right
 * place, the single scroll region, the painted-out mirror and the bezel inset
 * for free, and if any of them stops getting one of those, this notices.
 */

import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Settings, settingsPage } from '../src/ui/Settings.js';
import { Passport, decodeSize, passportPage } from '../src/ui/Passport.js';
import { Scan, scanPage } from '../src/ui/Scan.js';
import { Terminal, terminalPage } from '../src/ui/Terminal.js';
import { CampfirePanel, campfirePage } from '../src/ui/Campfire.js';
import { waysPage } from '../src/ui/Hud.js';
import { bezelInset } from '../src/ui/Frame.js';
import { closeRect, notePage, overlayPage, overlayView, type KeepClear } from '../src/ui/PixelPanel.js';
import { GLOBAL_CSS, TOKENS } from '../src/ui/styles.js';
import { hasGlyph } from '../src/render/bitmapFont.js';
import { ENVIRONMENTS } from '@somemore/content';
import { deriveMachineIdentity, deriveSandwich, PROGRAMS, type SandwichRecord, type WayTo } from '@somemore/sim';
import type { Campfire } from '../src/net/campfire.js';
import type { ScanFlow, ScanState } from '../src/net/codes.js';
import {
  PanelBuffer,
  controlById,
  drawPlaces,
  drawStamp,
  focusTargets,
  keepPlace,
  layoutPanel,
  panelTextMetrics,
  stampSeed,
  toScreen,
  type PanelBlock,
  type PanelLayout,
  type PressedMark,
} from '../src/ui/pixel/index.js';
import { DEFAULT_ACCESSIBILITY, DEFAULT_AUDIO, type PassportState } from '../src/state/store.js';
import { DEFAULT_RENDER_SETTINGS } from '../src/render/ps1.js';

const PASSPORT: PassportState = {
  playerId: 'anon-test',
  createdAt: 0,
  displayName: 'Camper',
  entries: [],
  photos: [],
  stamps: [],
  visitedEnvironments: [],
  campsites: {},
  species: {},
  sandwichCount: 0,
  linkedProvider: 'none',
  redeemedCodes: [],
};

/** Somebody who has come upon one thing at each of a few campsites. */
function foundAt(at: Readonly<Record<string, readonly [environmentId: string, secretId: string]>>, visits = 2): PassportState {
  const campsites = Object.entries(at).map(([seed, [environmentId, secretId]]) => [
    seed,
    { campsiteSeed: seed, environmentId, visits, lastVisitAt: 0, secrets: [{ secretId, at: 1, visitIndex: 1, oneTime: true, evidence: '' }], residents: {}, traces: [], sightings: [], constellations: [] },
  ]);
  return { ...PASSPORT, campsites: Object.fromEntries(campsites) as PassportState['campsites'] };
}

/** In which order the files are. */
const order = (secretId: string): number => ENVIRONMENTS.flatMap(({ secrets }) => secrets).findIndex(({ id }) => id === secretId);

function settingsMarkup(scale = 1): string {
  return renderToStaticMarkup(
    createElement(Settings, {
      render: DEFAULT_RENDER_SETTINGS,
      accessibility: { ...DEFAULT_ACCESSIBILITY, textScale: scale },
      audio: DEFAULT_AUDIO,
      onRender: () => {},
      onAccessibility: () => {},
      onAudio: () => {},
      onClose: () => {},
    }),
  );
}

function passportMarkup(scale = 1, passport: PassportState = PASSPORT): string {
  return renderToStaticMarkup(
    createElement(Passport, {
      passport,
      onClose: () => {},
      onLink: () => {},
      textScale: scale,
    }),
  );
}

/* -------------------------------------------------------------------------- */
/* The three that arrived last                                                */
/* -------------------------------------------------------------------------- */

/**
 * A sandwich the simulation would actually produce.
 *
 * The terminal prints its provenance, and provenance built out of placeholder
 * numbers would not tell us whether a real serial fits the measure — which is
 * exactly the kind of thing the drawn panel can get wrong and the CSS one
 * could not.
 */
function makeSandwich(): SandwichRecord {
  return deriveSandwich({
    roast: {
      brown: 0.6, char: 0.05, blister: 0.2, evenness: 0.8, sidedness: 0.1,
      peakTempC: 194, melt: 0.3, fallen: false, ignitionCount: 0, flameSeconds: 0,
      seconds: 74.2, rotationTravel: 40, descriptors: ['evenly-golden'], label: 'Evenly golden',
    },
    assembly: {
      misalignment: 0.004, maxMisalignment: 0.006, lean: 0.02, squish: 0.4,
      crumbs: 0.3, smear: 0.2, seconds: 20, tidiness: 0.8, label: 'Neatly stacked',
    },
    machine: {
      serial: deriveMachineIdentity('camp-overlay', 'pine_hollow').serial,
      program: 'standard', durationSeconds: 50, peakFrost: 0.7,
      minChamberTempC: -28, quirkIds: [], firmness: PROGRAMS.standard.firmness,
    },
    environmentId: 'pine_hollow',
    campsiteSeed: 'camp-overlay',
    createdAt: Date.UTC(2026, 0, 1),
    index: 1,
  });
}

const SANDWICH = makeSandwich();

/** A booklet with something in every part of it. */
const FULL: PassportState = {
  ...foundAt({ shore: ['longlight_shore', 'ls_boot_in_the_planks'], fells: ['foxglove_fells', 'ff_the_dance_band'] }),
  stamps: ['stamp-golden', 'stamp-first-night'],
  photos: ['The fire', 'Something moved by the water, at Longlight Shore', 'The pines'].map((caption, n) => ({ id: `p${n}`, dataUrl: '', caption, takenAt: 0, environmentId: 'longlight_shore', stage: 'at-fire' })) as unknown as PassportState['photos'],
  entries: Array.from({ length: 3 }, (_, n) => ({ id: SANDWICH.id, sandwich: { ...SANDWICH, seed: n + 1 }, savedAt: Date.UTC(2026, 4, 12 + n, 22) })),
};

const SCAN_STATE: ScanState = {
  stage: 'idle',
  message: null,
  awarded: null,
  result: null,
  inviteToken: null,
  decidedOffline: false,
  failure: null,
};

/** Enough of a `ScanFlow` to render one: the panel reads its state and nothing else. */
const SCAN_FLOW = {
  state: SCAN_STATE,
  subscribe: () => () => {},
  submit: async () => {},
  reset: () => {},
} as unknown as ScanFlow;

/**
 * A fire with two people at it.
 *
 * A stand-in rather than a real `Campfire`, which needs a transport and a
 * session: what is being checked here is the *panel*, and the panel's whole
 * input is this shape. Two people rather than none, because a roster with
 * somebody in it is the case with the controls in it.
 */
const FIRE = {
  accountId: 'me',
  joined: true,
  status: 'joined',
  statusDetail: null,
  latencyMs: 42,
  catchingUp: false,
  notes: [],
  chat: [{ at: 1, from: 'acct-0', name: 'Wren Alvarez', text: 'pull up a log' }],
  roster: {
    everyone: [
      { accountId: 'acct-0', name: 'Wren Alvarez', phase: 'here', activity: 'roasting', micMuted: false, blocked: false, volume: 0.8 },
      { accountId: 'acct-1', name: 'Tomas Bell', phase: 'here', activity: 'assembling', micMuted: true, blocked: false, volume: 1 },
    ],
  },
  roasts: () => false,
  canHandTo: () => true,
  voice: { status: 'text_and_gesture', mode: 'off', muted: false, provider: null, reason: 'nothing is configured' },
  requestVoice: () => {},
  offer: () => {},
  block: () => {},
  say: () => true,
  gesture: () => {},
  depart: () => {},
} as unknown as Campfire;

function scanMarkup(scale = 1): string {
  return renderToStaticMarkup(
    createElement(Scan, { flow: SCAN_FLOW, textScale: scale, onClose: () => {} }),
  );
}

function terminalMarkup(scale = 1): string {
  return renderToStaticMarkup(
    createElement(Terminal, { sandwich: SANDWICH, textScale: scale, onClose: () => {} }),
  );
}

function campfireMarkup(scale = 1): string {
  return renderToStaticMarkup(
    createElement(CampfirePanel, {
      fire: FIRE,
      textScale: scale,
      highContrast: false,
      onClose: () => {},
    }),
  );
}

/**
 * Every drawn overlay in the product.
 *
 * All five, on one table, because there is one kit: a panel that stops getting
 * the close button in the right place, or the single scroll region, or the
 * painted-out mirror, has stopped being made of the same thing as the others
 * and this is where that shows.
 */
const PANELS: readonly (readonly [string, (scale?: number) => string, string])[] = [
  ['Settings', settingsMarkup, 'Close settings'],
  ['Passport', passportMarkup, 'Close passport'],
  ['Scan', scanMarkup, 'Close'],
  ['Terminal', terminalMarkup, 'Close terminal'],
  ['Campfire', campfireMarkup, 'Close'],
];

/** Every text scale the settings panel can actually be set to (0.85..1.8). */
const TEXT_SCALES = Array.from({ length: 20 }, (_, i) => Number((0.85 + i * 0.05).toFixed(2)));

/** The viewport `useViewportSize` reports with no window, which is what SSR gets. */
const SSR_VIEWPORT = { width: 1024, height: 768, inset: 0 } as const;

function blocksFor(panel: string): PanelBlock[] {
  switch (panel) {
    case 'Settings':
      return settingsPage(DEFAULT_RENDER_SETTINGS, DEFAULT_ACCESSIBILITY, DEFAULT_AUDIO, {
        onRender: () => {},
        onAccessibility: () => {},
        onAudio: () => {},
      }).blocks;
    case 'Scan':
      return scanPage(SCAN_STATE, '', { cameraAvailable: false, cameraOpen: false, cameraNote: null }).blocks;
    case 'Terminal':
      return terminalPage(SANDWICH, 'terminal', null, EMPTY_ADDRESS, '', false).blocks;
    case 'Campfire':
      return campfirePage(FIRE, '').blocks;
    default:
      return passportPage(PASSPORT, undefined, true).blocks;
  }
}

const EMPTY_ADDRESS = {
  name: '', line1: '', line2: null, city: '', region: '',
  postalCode: '', country: 'US', phone: null,
} as const;

/** One element's inline `left/top/width/height`, in CSS pixels. */
function boxOf(tag: string): { left: number; top: number; width: number; height: number } | null {
  const style = /style="([^"]*)"/.exec(tag)?.[1];
  if (style === undefined) return null;
  const number = (name: string): number => {
    // `px` is optional because React writes a zero-length offset as `left:0`.
    const found = new RegExp(`(?:^|;)\\s*${name}:\\s*(-?[\\d.]+)(?:px)?(?:;|$)`).exec(style);
    return found === null ? Number.NaN : Number(found[1]);
  };
  const box = { left: number('left'), top: number('top'), width: number('width'), height: number('height') };
  return Number.isNaN(box.left) ? null : box;
}

describe('a panel drawn into the buffer', () => {
  for (const [name, markup, closeLabel] of PANELS) {
    describe(name, () => {
      it('is a canvas with exactly one scroll region over it', () => {
        const html = markup();
        expect([...html.matchAll(/<canvas/g)]).toHaveLength(1);
        // The scroll region is the only thing in the panel that scrolls, and
        // it is a real one: the canvas is a projection of where it has got to,
        // not a second idea of it.
        expect([...html.matchAll(/overflow-y:\s*auto/g)]).toHaveLength(1);
      });

      /*
       * A dialog you cannot shut once you have read to the bottom of it. The
       * button being first in the document is also what `useDialog` relies on
       * to land focus somewhere sensible when the panel opens.
       */
      it('keeps the way out above the scroll region, and first in the document', () => {
        const html = markup();
        const close = html.indexOf(`aria-label="${closeLabel}"`);
        expect(close).toBeGreaterThan(-1);
        expect(close).toBeLessThan(html.indexOf('overflow-y:auto'));
        const firstFocusable = /<(?:button|input|a|select|textarea)\b[^>]*>/.exec(html);
        expect(firstFocusable?.[0]).toContain(closeLabel);
      });

      /* The X in the corner was U+00D7 in the system sans at 22 points: the
         one glyph on these panels that an art grade named outright. It is two
         drawn diagonals on a bevelled cap now, and the button over it is
         empty — the mark is pixels, not type. */
      it('draws its own close mark rather than setting one in a font', () => {
        const close = new RegExp(`<button[^>]*aria-label="${closeLabel}"[^>]*>([^<]*)</button>`).exec(markup());
        expect(close, 'the close button was not found').not.toBeNull();
        expect(close![1], 'the close button still has a glyph in it').toBe('');
      });

      /*
       * Nothing the browser draws draws anything.
       *
       * The whole conversion rests on one rule: the DOM means, the canvas
       * draws. A mirrored element that paints so much as a border is a second
       * renderer in the window, which is the defect being fixed. Every one of
       * them is `opacity: 0`, and none of them is `display: none`,
       * `visibility: hidden` or clipped to a pixel — that is the other half of
       * the same rule, and it is the half a screen reader cares about.
       */
      it('paints nothing itself, and hides nothing from anybody', () => {
        const html = markup();
        const painted = [...html.matchAll(/style="([^"]*)"/g)]
          .map((match) => match[1] ?? '')
          .filter((style) => /(?:^|;)(?:background|border|box-shadow|text-shadow):(?!\s*(?:transparent|0|none))/.test(style));
        expect(painted).toEqual([]);
        expect(html).not.toMatch(/visibility:\s*hidden/);
        expect(html).not.toMatch(/display:\s*none/);
        expect(html).not.toMatch(/clip(?:-path)?:/);
        // The canvas is the picture of all of it, so it is the one node that
        // should be hidden from the accessibility tree.
        expect(html).toMatch(/<canvas[^>]*aria-hidden/);
      });

      /*
       * Whole pixels, at every scale the player can choose.
       *
       * The old panel could ask a browser for 14.375px and get smeared stems.
       * A five-pixel bitmap face cannot be asked for that at all, so what this
       * checks now is the thing that replaced it: that the dial still moves
       * something at every one of its twenty stops, and that everything it
       * moves is a whole number of buffer pixels.
       */
      it('lands every one of the twenty text scales on whole pixels', () => {
        const seen = new Set<string>();
        for (const scale of TEXT_SCALES) {
          const type = panelTextMetrics(scale);
          expect(Number.isInteger(type.scale)).toBe(true);
          for (const [key, value] of Object.entries(type.metrics)) {
            expect(Number.isInteger(value), `${key} is ${String(value)} at ${scale}x`).toBe(true);
          }
          seen.add(`${type.scale}/${String(type.metrics.leading)}/${String(type.metrics.padding)}`);
        }
        // Two glyph sizes is all a bitmap face has. If the dial only ever
        // produced two states it would be a control that does nothing at
        // eighteen of its stops, which is the defect `sliderReadout` has a
        // page of notes about — so the rest of it has to buy something.
        expect(seen.size).toBeGreaterThan(2);
      });

      /*
       * The bezel, reaching the arithmetic rather than being remembered.
       *
       * `Frame` draws a nine-slice rail over every edge of the viewport, and
       * the overlays had never heard of it: they padded themselves by `4vmin`,
       * which clears 18 pixels at 1280 wide and does not at 393. The panel
       * rectangle is chosen *after* the inset is converted into buffer pixels
       * now, so a page under the rail is not a thing that can be forgotten.
       */
      it('never lets a page overhang the bezel the build draws over the viewport', () => {
        for (const inset of [0, 9, 18, 40]) {
          const { view, spec } = overlayPage(1280, 720, inset, blocksFor(name), 1);
          expect(spec.rect.x * view.scale).toBeGreaterThanOrEqual(inset);
          expect(spec.rect.y * view.scale).toBeGreaterThanOrEqual(inset);
          expect((spec.rect.x + spec.rect.width) * view.scale).toBeLessThanOrEqual(1280 - inset);
          expect((spec.rect.y + spec.rect.height) * view.scale).toBeLessThanOrEqual(720 - inset);
        }
      });
    });
  }
});

/* -------------------------------------------------------------------------- */
/* Getting to all of it                                                       */
/* -------------------------------------------------------------------------- */

const WINDOWS = [
  [1280, 720], [1920, 1080], [2560, 1300], [844, 390], [390, 844], [360, 640],
] as const;

/** Every page, and the step of the terminal that is longer than its first. */
const PAGES: readonly (readonly [string, readonly PanelBlock[]])[] = [
  ...PANELS.map(([name]) => [name, blocksFor(name)] as const),
  ['Checkout', terminalPage(SANDWICH, 'checkout', null, EMPTY_ADDRESS, '', true).blocks],
];

/** As it is drawn, by how many eighths of a turn to the right it is. */
const ARROW_OF = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

function laidOut(blocks: readonly PanelBlock[], [width, height]: readonly [number, number], text: number, inset = 10) {
  const { view, spec } = overlayPage(width, height, inset, blocks, text);
  return { view, spec, layout: layoutPanel(spec) };
}

/** The first resting place at which a control is in the picture. */
function restingOn(page: ReturnType<typeof laidOut>, id: string): PanelLayout {
  const found = page.layout.scroll.rows
    .map((row) => layoutPanel({ ...page.spec, scrollTop: row.top }))
    .find((layout) => controlById(layout, id)?.visible === true);
  if (found === undefined) throw new Error(`${id} cannot be brought into the picture`);
  return found;
}

describe('drawn rather than said', () => {
  const NEW: PassportState = { ...PASSPORT, stamps: [], photos: [], entries: [], redeemedCodes: [] };

  it('leaves room in a new booklet, and does not write that it is empty', () => {
    const { blocks } = passportPage(NEW, undefined, true);
    const places = blocks.flatMap((block) => (block.kind === 'places' ? [block] : []));
    expect(places.map((block) => block.of)).toEqual(['stamp', 'photo', 'stub', 'record']);
    for (const block of blocks) if (block.kind === 'body') expect(block.text).not.toMatch(/yet|nothing/i);
    // Whoever is having the page read to them is told.
    const html = renderToStaticMarkup(
      createElement(Passport, { passport: NEW, onClose: () => {}, onLink: () => {}, textScale: 1 }),
    );
    for (const block of places) expect(html).toContain(block.said);
  });

  it('draws every place, inside its own rectangle and differently from the next', () => {
    const { blocks } = passportPage(NEW, undefined, true);
    for (const text of [1, 1.8]) {
      const { layout } = laidOut(blocks, [1280, 1400], text);
      const drawn = new Set<string>();
      for (const block of layout.blocks) {
        if (block.block.kind !== 'places') continue;
        const ink: string[] = [];
        const { rect } = block;
        drawPlaces(
          {
            width: 4000,
            height: 4000,
            fill: (x, y, w, h) => {
              expect(x >= rect.x && y >= rect.y && x + w <= rect.x + rect.width && y + h <= rect.y + rect.height, `${block.id} at ${x},${y}`).toBe(true);
              ink.push(`${x - rect.x},${y - rect.y},${w},${h}`);
            },
          },
          rect,
          block.block.of,
        );
        expect(ink.length, block.id).toBeGreaterThan(40);
        drawn.add(ink.join(' '));
      }
      expect(drawn.size).toBe(4);
    }
  });

  it('has a cap for every key, with the words for it left on the page', () => {
    const html = settingsMarkup(1);
    for (const said of ['Walk: W, A, S, D', 'left arrow, up arrow', 'left bracket, right bracket', 'Close: Esc']) {
      expect(html).toContain(said);
    }
    for (const size of WINDOWS) {
      const { layout } = laidOut(blocksFor('Settings'), size, 1);
      const keys = layout.blocks.find((block) => block.kind === 'keys')!;
      const { x, width } = layout.content;
      expect(keys.caps.length).toBeGreaterThan(40);
      keys.caps.forEach((cap, i) => {
        expect(cap.rect.x).toBeGreaterThanOrEqual(x);
        expect(cap.rect.x + cap.rect.width).toBeLessThanOrEqual(x + width);
        expect(cap.line.rect.width).toBeLessThan(cap.rect.width);
        // Not on the one before it, and not on any of the words.
        for (const other of [...keys.caps.slice(0, i).map((c) => c.rect), ...keys.lines.map((line) => line.rect)]) {
          const apart =
            other.x + other.width <= cap.rect.x || cap.rect.x + cap.rect.width <= other.x ||
            other.y + other.height <= cap.rect.y || cap.rect.y + cap.rect.height <= other.y;
          expect(apart, `${cap.line.text} at ${size.join('x')}`).toBe(true);
        }
      });
    }
  });
});

describe('the ways there are from here, as a page', () => {
  /** As many as there ever are, by the longest names in the catalogue, at every one of the ways there are to point. */
  const names = ENVIRONMENTS.flatMap(({ scene, activities }) => [...scene.landmarks, ...activities].map(({ label }) => label)).sort((a, b) => b.length - a.length);
  const most: readonly WayTo[] = Array.from({ length: 8 }, (_, i) => ({ id: String(i), name: names[i]!, eighth: i as WayTo['eighth'], paces: i === 2 ? null : 3 + i * 15 }));
  const usual: readonly WayTo[] = [
    { id: 'fire', name: 'The fire', eighth: 0, paces: 3 },
    { id: 'moth-sheet', name: 'Hang the moth sheet', eighth: 7, paces: 12 },
    { id: 'bear_box', name: 'The bear box', eighth: 2, paces: 9 },
    { id: 'the_creek', name: 'The creek', eighth: 4, paces: 14 },
    { id: 'far_range', name: 'The far range', eighth: 1, paces: null },
    { id: 'something', name: 'Something moving', eighth: 5, paces: null },
  ];
  type Size = readonly [number, number];
  const SMALL: readonly Size[] = [[320, 568], [375, 667], [568, 320], [667, 375]];
  const SIZES: readonly Size[] = [...WINDOWS, ...SMALL];
  /** What the HUD has on a page that large, as near as makes no difference: in the corners, the pad, and the two buttons that there always are. */
  const clear = ([width, height]: Size, names = false): KeepClear => {
    const [button, row] = names ? [170, 56] : [48, 48];
    const isWide = width > height;
    return {
      corners: [
        { left: 21, top: 21, right: 130, bottom: 65 },
        { left: width - 21 - (names && !isWide ? button : button * 2 + 8), top: 21, right: width - 21, bottom: 21 + (names && !isWide ? row * 2 + 8 : row) },
      ],
      thumbs: [
        { left: 21, top: height - 125, right: 125, bottom: height - 21 },
        { left: width - 21 - button, top: height - 21 - row * 2 - 8, right: width - 21, bottom: height - 21 },
      ],
    };
  };
  const listed = (ways: readonly WayTo[], size: Size, text: number, clearOf = clear(size)) => {
    const { spec, view } = notePage(...size, 10, waysPage(ways), text, clearOf);
    const layout = layoutPanel(spec);
    // Where it is, on the page itself.
    const { x, y, width, height } = spec.rect;
    const on = { left: x * view.scale, top: y * view.scale, right: (x + width) * view.scale, bottom: (y + height) * view.scale };
    return { spec, view, layout, on };
  };

  it('has an arrow that the font can draw for every way there is, and no two the same', () => {
    const [block] = waysPage(most);
    const arrows = block!.kind === 'ways' ? block!.rows.map(({ arrow }) => arrow) : [];
    expect(new Set(arrows).size).toBe(8);
    for (const arrow of arrows) expect(hasGlyph(arrow), arrow).toBe(true);
  });

  it('says what the number is of once, and leaves out the one that there is none for', () => {
    const [block] = waysPage(usual);
    expect(block!.kind === 'ways' && block!.rows.map(({ far }) => far)).toEqual(['3 paces', '12', '9', '14', '', '']);
    const [near] = waysPage([{ ...usual[4]! }, { ...usual[0]!, paces: 1 }, usual[1]!]);
    expect(near!.kind === 'ways' && near!.rows.map(({ far }) => far)).toEqual(['', '1 pace', '12']);
  });

  it('has each number at the end of its own name, and never on the words', () => {
    for (const ways of [usual, most]) for (const size of SIZES) for (const text of [0.85, 1, 1.45, 1.8]) {
      const { layout } = listed(ways, size, text);
      const at = `${size.join('x')} at ${String(text)}`;
      const lines = [...layout.blocks[0]!.lines];
      const arrows = ways.map(({ eighth }) => lines.splice(lines.findIndex(({ text: said }) => said === ARROW_OF[eighth]), 1)[0]!);
      const ends = new Set<number>();
      for (const [i, { name, paces }] of ways.entries()) {
        const own = lines.filter(({ rect }) => rect.y >= arrows[i]!.rect.y && rect.y < (arrows[i + 1]?.rect.y ?? Infinity));
        const number = paces === null ? null : own.find(({ tone }) => tone === 'soft')!;
        const said = own.filter((line) => line !== number);
        // All of the name, a row at a time, from the row that its arrow is on.
        expect(said.map(({ text: words }) => words).join(' '), at).toBe(name);
        expect(said[0]!.rect.y, `${name}, ${at}`).toBe(arrows[i]!.rect.y);
        for (const { rect } of said) expect(arrows[i]!.rect.x + arrows[i]!.rect.width, `${name}, ${at}`).toBeLessThan(rect.x);
        if (!number) continue;
        ends.add(number.rect.x + number.rect.width);
        const last = said.at(-1)!;
        if (number.rect.y === last.rect.y) expect(last.rect.x + last.rect.width, `${name}, ${at}`).toBeLessThan(number.rect.x);
        // And by itself only if it says what it is the number of, or the name is one word.
        else expect(number.text.includes('pace') || !last.text.includes(' '), `${name} over ${number.text}, ${at}`).toBe(true);
        expect(number.rect.y, `${name}, ${at}`).toBeGreaterThanOrEqual(last.rect.y);
      }
      expect(ends.size, at).toBe(1);
    }
  });

  it('is never over what puts it away or what they walk with, and never empty', () => {
    const over = (a: KeepClear['corners'][number], b: KeepClear['corners'][number]): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    for (const ways of [usual, most]) for (const size of SIZES) for (const text of [1, 1.4, 1.8]) for (const names of [false, true]) {
      const clearOf = clear(size, names);
      const { layout, on } = listed(ways, size, text, clearOf);
      const at = `${size.join('x')} at ${String(text)}${names ? ', with names' : ''}`;
      for (const one of clearOf.thumbs) expect(over(on, one), at).toBe(false);
      expect(on.left >= 0 && on.top >= 0 && on.right <= size[0] && on.bottom <= size[1], at).toBe(true);
      // Over the corners as well only where the page is small for it.
      if (ways === usual && text === 1 && size[1] > 500) for (const one of clearOf.corners) expect(over(on, one), at).toBe(false);
      // The nearest thing at the least, and as far down as it takes to all of them.
      const first = layout.blocks[0]!.lines.filter(({ rect }) => rect.y < (layout.blocks[0]!.lines.find(({ text: said }) => said === ARROW_OF[ways[1]!.eighth])?.rect.y ?? 0));
      const foot = layout.cut?.y ?? layout.content.y + layout.content.height;
      expect(first.length, at).toBeGreaterThan(2);
      for (const { rect, text: said } of first) expect(rect.y + rect.height, `"${said}", ${at}`).toBeLessThanOrEqual(foot);
      if (layout.cut) expect(layout.scroll.max, at).toBeGreaterThan(0);
    }
  });

  it('is no bigger than what is on it, and all of it is to be seen at once', () => {
    for (const size of SIZES) {
      const { spec, view, layout } = listed(usual, size, 1);
      const at = size.join('x');
      expect(layout.overflow, at).toBe(false);
      const [left, right] = [Math.min(...layout.blocks[0]!.lines.map(({ rect }) => rect.x)), Math.max(...layout.blocks[0]!.lines.map(({ rect }) => rect.x + rect.width))];
      expect(spec.rect.width - (right - left), at).toBeLessThan(32 * layout.metrics.scale);
      // Less than a fifth of the picture, on anything but the smallest phones there are. It was up to three fifths, and there was more to scroll to.
      expect((spec.rect.width * spec.rect.height * view.scale ** 2) / (size[0] * size[1]), at).toBeLessThan(Math.min(...size) <= 375 ? 0.27 : 0.2);
    }
  });
});

describe('getting to all of a page', () => {
  /*
   * With offsets a scroller can reach, and no others. This was once checked
   * with an offset of ten thousand, and nobody could bring the last row of any
   * long page into the picture.
   */
  it('brings every control into the picture, in every window, at every type size', () => {
    for (const [name, blocks] of PAGES) {
      for (const size of WINDOWS) {
        for (const text of [0.85, 1, 1.45, 1.5, 1.8]) {
          const { layout, spec } = laidOut(blocks, size, text);
          const shown = new Set<string>();
          for (const row of layout.scroll.rows) {
            for (const target of focusTargets(layoutPanel({ ...spec, scrollTop: row.top }))) {
              if (target.visible) shown.add(target.id);
            }
          }
          const missing = focusTargets(layout).filter((target) => !shown.has(target.id));
          expect(missing.map((target) => target.id), `${name} at ${size.join('x')}, text ${text}`).toEqual([]);
        }
      }
    }
  });

  it('never has the way out over the writing, wherever the page has got to', () => {
    // The ring round it is three pixels wide.
    const ring = 3;
    for (const [name, blocks] of PAGES) {
      for (const size of WINDOWS) {
        for (const text of [1, 1.8]) {
          const { layout } = laidOut(blocks, size, text);
          const tab = closeRect(layout.panel, layout.metrics.scale);
          expect(tab.y + tab.height + ring, `${name} at ${size.join('x')}, text ${text}`).toBeLessThanOrEqual(layout.content.y);
        }
      }
    }
  });

  it('gives the browser exactly that far to scroll', () => {
    for (const [name, markup] of PANELS) {
      const html = markup(1.8);
      // The passport's own markup is given no way to add a code.
      const blocks = name === 'Passport' ? passportPage(PASSPORT, undefined, false).blocks : blocksFor(name);
      const scroller = boxOf(/<div role="group"[^>]*>/.exec(html)![0])!;
      const inner = Number(/position:relative;height:(\d+)px/.exec(html)![1]);
      const { view, spec } = overlayPage(
        SSR_VIEWPORT.width, SSR_VIEWPORT.height, SSR_VIEWPORT.inset, blocks, 1.8,
      );
      const { scroll, overflow } = layoutPanel(spec);
      expect(inner - scroller.height, name).toBe(scroll.max * view.scale);
      if (name !== 'Scan') expect(overflow, `${name} does not scroll here, so this proved nothing`).toBe(true);
    }
  });

  it('keeps the control in use in the picture when the type doubles under it', () => {
    for (const size of WINDOWS) {
      const small = laidOut(blocksFor('Settings'), size, 1.45);
      const large = laidOut(blocksFor('Settings'), size, 1.5);
      for (const target of focusTargets(small.layout)) {
        const to = keepPlace(restingOn(small, target.id), large.layout, target.id);
        const after = layoutPanel({ ...large.spec, scrollTop: to });
        expect(controlById(after, target.id)?.visible, `${target.id} at ${size.join('x')}`).toBe(true);
      }
    }
  });

  it('has something on every page, and no heading by itself at the foot of one', () => {
    for (const [name, blocks] of [...PAGES, ['a full booklet', passportPage(FULL, FULL.campsites['shore'], true).blocks] as const]) {
      // And the smallest phones there are, which are the lowest pages there are.
      for (const size of [...WINDOWS, [667, 375], [568, 320], [320, 568]] as const) {
        for (const text of [1, 1.45, 1.8]) {
          const { spec, layout } = laidOut(blocks, size, text, bezelInset(size[0], true));
          for (const { top } of layout.scroll.rows) {
            const shown = layoutPanel({ ...spec, scrollTop: top });
            const last = shown.blocks.filter((block) => block.visible).pop();
            const where = `${last?.id} at ${top}: ${name} at ${size.join('x')}, text ${text}`;
            expect(last, where).toBeDefined();
            if (shown.cut === null || last!.kind !== 'heading') continue;
            // The largest type on the lowest page of all: a print small enough to go under that would be a stamp.
            expect([size.join('x'), text, last!.id], where).toEqual(['568x320', 1.8, 'photos-label']);
          }
        }
      }
    }
  });

  it('keeps the reader on the same line when the window changes or somebody leaves', () => {
    const topBlock = (layout: PanelLayout): string =>
      layout.blocks.find((block) => block.rect.y + block.rect.height > layout.content.y)!.id;
    const fire = blocksFor('Campfire');
    const wide = laidOut(fire, [1280, 720], 1);
    const sideways = laidOut(fire, [844, 390], 1);
    for (const row of wide.layout.scroll.rows) {
      const before = layoutPanel({ ...wide.spec, scrollTop: row.top });
      // Nothing has changed, so nothing moves.
      expect(keepPlace(before, wide.layout, null)).toBe(row.top);
      const after = layoutPanel({ ...sideways.spec, scrollTop: keepPlace(before, sideways.layout, null) });
      expect(topBlock(after)).toBe(topBlock(before));
    }
    const second = wide.layout.blocks.find((block) => block.id === 'who-acct-1')!;
    const before = layoutPanel({ ...wide.spec, scrollTop: second.rect.y - wide.layout.content.y });
    const alone = laidOut(fire.filter((block) => !block.id.endsWith('acct-0')), [1280, 720], 1);
    const after = layoutPanel({ ...alone.spec, scrollTop: keepPlace(before, alone.layout, null) });
    expect(topBlock(before)).toBe('who-acct-1');
    // Who was second is first now, and the name of the list has come down to them.
    expect(after.blocks.filter((block) => block.visible).slice(0, 2).map(({ id }) => id)).toEqual(['roster-label', 'who-acct-1']);
  });

  it('keeps the line somebody is writing in the picture while the others talk', () => {
    const said = (lines: number): PanelBlock[] =>
      campfirePage(
        {
          ...FIRE,
          chat: Array.from({ length: lines }, (_, at) => ({ at, from: 'x', name: 'Wren', text: `line ${at}` })),
        } as unknown as Campfire,
        'half a sen',
      ).blocks;
    for (const size of WINDOWS) {
      let layout = restingOn(laidOut(said(1), size, 1), 'draft');
      for (let lines = 2; lines < 30; lines++) {
        const now = laidOut(said(lines), size, 1);
        layout = layoutPanel({ ...now.spec, scrollTop: keepPlace(layout, now.layout, 'draft') });
        expect(controlById(layout, 'draft')?.visible, `${lines} lines at ${size.join('x')}`).toBe(true);
      }
    }
  });
});

describe('large type on a phone', () => {
  it('breaks no word of a label to keep its reading beside it', () => {
    for (const text of [1.5, 1.8]) {
      const { layout } = laidOut(blocksFor('Settings'), [390, 844], text);
      for (const target of layout.blocks.flatMap((block) => block.controls)) {
        if (target.kind !== 'slider') continue;
        const set = target.lines.filter((line) => line.tone === 'ink').flatMap((line) => line.text.split(' '));
        expect(set, target.id).toEqual(target.label.split(' '));
      }
    }
  });
});

describe('the photographs in the passport', () => {
  it('are decoded at their own shape, and large enough to print from', () => {
    for (const [width, height] of [[480, 1039], [480, 270], [480, 203], [480, 360]] as const) {
      const size = decodeSize(width, height);
      expect(size.width / size.height).toBeCloseTo(width / height, 1);
      const spare = Math.min(size.width / 160, size.height / 120);
      expect(spare).toBeGreaterThanOrEqual(0.99);
      expect(spare).toBeLessThan(1.02);
    }
  });
});

/*
 * The seam, measured.
 *
 * `ui/pixel/panel.ts` says the canvas draws and the DOM means, and the one way
 * that arrangement fails silently is a control mirrored *near* the pixels it
 * stands for rather than *on* them: the picture invites a click somewhere the
 * hit target is not. Nothing about that shows up in a screenshot, in a type
 * check or in an accessibility audit — every element is present, named and
 * operable, and the panel is simply lying about where its buttons are.
 */
describe('what the DOM puts over what the canvas drew', () => {
  const settingsBlocks = (): PanelBlock[] =>
    settingsPage(DEFAULT_RENDER_SETTINGS, DEFAULT_ACCESSIBILITY, DEFAULT_AUDIO, {
      onRender: () => {},
      onAccessibility: () => {},
      onAudio: () => {},
    }).blocks;

  it('gives every drawn control a real element with a role and a name', () => {
    const html = settingsMarkup();
    const { spec } = overlayPage(
      SSR_VIEWPORT.width,
      SSR_VIEWPORT.height,
      SSR_VIEWPORT.inset,
      settingsBlocks(),
      DEFAULT_ACCESSIBILITY.textScale,
    );
    const targets = focusTargets(layoutPanel(spec));
    expect(targets.length).toBeGreaterThan(15);
    const inputs = [...html.matchAll(/<input[^>]*>/g)].map((match) => match[0]);
    const checkboxes = inputs.filter((tag) => tag.includes('type="checkbox"')).length;
    const ranges = inputs.filter((tag) => tag.includes('type="range"')).length;
    expect(checkboxes).toBe(targets.filter((target) => target.role === 'checkbox').length);
    expect(ranges).toBe(targets.filter((target) => target.role === 'slider').length);
    // And the name comes from a real label, which is what
    // `getByRole('checkbox', { name: /Simplified gestures/ })` resolves.
    for (const target of targets) expect(html).toContain(`<span>${target.label}</span>`);
  });

  it('puts each of them exactly over the pixels it stands for', () => {
    const html = settingsMarkup();
    const { view, spec } = overlayPage(
      SSR_VIEWPORT.width,
      SSR_VIEWPORT.height,
      SSR_VIEWPORT.inset,
      settingsBlocks(),
      DEFAULT_ACCESSIBILITY.textScale,
    );
    const layout = layoutPanel(spec);
    const rows = [...html.matchAll(/<label[^>]*>/g)].map((match) => boxOf(match[0]));
    const drawn = layout.blocks
      .flatMap((block) => block.controls)
      .filter((control) => control.kind !== 'button');
    expect(rows.length).toBe(drawn.length);
    drawn.forEach((control, index) => {
      // The page's own coordinates: the scroller carries the offset, so at the
      // top of an unscrolled page these are the drawn ones less the content
      // origin. If the two ever disagree the picture and the hit target do.
      const expected = toScreen(
        {
          x: control.rect.x - layout.content.x,
          y: control.rect.y - layout.content.y + layout.scroll.top,
          width: control.rect.width,
          height: control.rect.height,
        },
        { scale: view.scale },
      );
      expect(rows[index], `control ${index} has no box`).not.toBeNull();
      expect(rows[index]!.left, `control ${index} left`).toBe(expected.left);
      expect(rows[index]!.top, `control ${index} top`).toBe(expected.top);
      expect(rows[index]!.width, `control ${index} width`).toBe(expected.width);
    });
  });
});

/*
 * The booklet's copy, which is the half of the Passport a drawing cannot check.
 */
describe('what the Passport prints', () => {
  const stamped: PassportState = {
    ...PASSPORT,
    stamps: ['stamp-golden', 'stamp-first-light'],
    sandwichCount: 47,
    redeemedCodes: [{ id: 'r1', awarded: 'free_kit added to your Passport.', batchId: 'b', redeemedAt: 0 }],
  };

  it('sets every character in a glyph the font actually has', () => {
    /*
     * A character with no glyph draws as a hollow box — correct behaviour for
     * a missing glyph, and a word with a box in it on the page. The booklet is
     * the panel with the most shipped copy on it, so it is the one that finds
     * these.
     */
    const { blocks } = passportPage(stamped, undefined, true);
    const undrawable = new Set<string>();
    for (const block of blocks) {
      const texts: string[] = [];
      if ('text' in block) texts.push(block.text);
      if (block.kind === 'stamps') for (const mark of block.marks) texts.push(mark.label);
      if (block.kind === 'controls') for (const control of block.controls) texts.push(control.label);
      for (const text of texts) {
        for (const character of text) {
          if (character !== '\n' && !hasGlyph(character)) undrawable.add(character);
        }
      }
    }
    expect([...undrawable]).toEqual([]);
  });

  /*
   * Spec §5.3. The Passport is a record of sandwiches, not a stat screen, and
   * the easiest way to turn it into one is to print a number that is already
   * in the state — `sandwichCount` is right there and has never been shown.
   */
  it('is a record rather than a total', () => {
    const { blocks } = passportPage({ ...stamped, entries: made(3) }, undefined, true);
    const printed = blocks.flatMap((block) => ('text' in block ? [block.text] : block.kind === 'smores' ? block.smores.map(({ name, when, said }) => `${name} ${when} ${said}`) : [])).join('\n');
    expect(printed).not.toContain('47');
    expect(printed).not.toMatch(/\b\d+\s*\/\s*\d+\b/);
    expect(printed.toLowerCase()).not.toMatch(/score|streak|total|complete/);
  });

  /** So many of them, each made on an evening of its own, and all of them the first of that evening. */
  const made = (many: number): PassportState['entries'] =>
    Array.from({ length: many }, (_, n) => ({ id: SANDWICH.id, sandwich: { ...SANDWICH, seed: n + 1 }, savedAt: Date.UTC(2026, 4, 12 + n, 22) }));

  it('shows each one they made, with its name and its night, and leaves the receipt to the machine', () => {
    const { blocks } = passportPage({ ...PASSPORT, entries: made(3) }, undefined, true);
    const record = blocks.flatMap((block) => (block.kind === 'smores' ? block.smores : []));
    expect(record.map(({ name, when }) => `${name}, ${when}`)).toEqual(['Golden, 12 May 2026', 'Golden, 13 May 2026', 'Golden, 14 May 2026']);
    // Two evenings call their first one the same, and they are still two.
    expect(new Set(record.map(({ id }) => id)).size).toBe(3);
    const printed = blocks.flatMap((block) => ('text' in block ? [block.text] : [])).join('\n');
    expect(printed).not.toMatch(/ROAST|STACK|UNIT|CYCLE|TURNED/);
    // Whoever cannot see it is told what there is to see.
    const html = passportMarkup(1, { ...PASSPORT, entries: made(1) });
    for (const words of ['Golden, 12 May 2026', SANDWICH.caption, 'Evenly golden', 'Neatly stacked']) expect(html).toContain(words);
  });

  it('draws one from before there was so much to it as a plain one', () => {
    const old = made(1).map((entry) => ({ ...entry, sandwich: { ...entry.sandwich, appearance: undefined as never } }));
    const [block] = passportPage({ ...PASSPORT, entries: old }, undefined, true).blocks.filter(({ kind }) => kind === 'smores');
    expect(block?.kind === 'smores' && block.smores[0]!.look.layerOffsets).toHaveLength(5);
  });

  it('calls what they found by its name, and never by what it is called in the code', () => {
    for (const { id, secrets } of ENVIRONMENTS) {
      const found = [...secrets.map((secret) => secret.id), 'one_that_is_not_in_the_file_any_more'].map((secretId) => ({ secretId, at: 1, visitIndex: 1, oneTime: true, evidence: 'What it leaves behind it, at some length.' }));
      const here = { environmentId: id, visits: 3, lastVisitAt: 0, secrets: found, residents: {}, traces: [], sightings: [], constellations: [] } as unknown as PassportState['campsites'][string];
      const printed = passportPage(PASSPORT, here, true).blocks.flatMap((block) => ('text' in block ? [block.text] : [])).join('\n');
      for (const { title } of secrets) expect(printed, id).toContain(title);
      expect(printed, id).not.toMatch(/_|leaves behind/);
    }
  });

  it('says once who has been seen there', () => {
    const here = { environmentId: 'longlight_shore', visits: 2, lastVisitAt: 0, secrets: [], residents: {}, traces: [], sightings: ['Beach fox, again.', 'Sand crabs', 'Sanderlings'], constellations: [] } as unknown as PassportState['campsites'][string];
    const { blocks } = passportPage(PASSPORT, here, true);
    expect(blocks.find(({ id }) => id === 'site-sightings')).toMatchObject({ text: 'Seen here: Beach fox, again · Sand crabs · Sanderlings' });
  });

  it('has nothing between its pages, nor room for it, until they have come upon it', () => {
    const between = (passport: PassportState, here?: PassportState['campsites'][string]): readonly PressedMark[] | undefined => {
      const { blocks, testIds } = passportPage(passport, here, true);
      const at = blocks.findIndex(({ kind }) => kind === 'pressed');
      expect(blocks.some((block) => block.kind === 'heading' && block.text === 'Between the pages')).toBe(at > 0);
      expect('pressed' in testIds).toBe(at > 0);
      const block = blocks[at];
      return block?.kind === 'pressed' ? block.things : undefined;
    };
    expect(between(PASSPORT)).toBeUndefined();
    // There is a good deal else to come upon, and none of that is in here.
    expect(between(foundAt({ shore: ['longlight_shore', 'ls_light_stutters'], grove: ['pine_hollow', 'ph_lantern_on_the_road'] }))).toBeUndefined();
    const shore = foundAt({ shore: ['longlight_shore', 'ls_boot_in_the_planks'] });
    const permit = { id: 'ls_boot_in_the_planks', thing: { of: 'permit', to: 'Foxglove Fells' } };
    expect(between(shore)).toMatchObject([permit]);
    // It goes where they go, and is there from the first evening on.
    const fells = foundAt({ shore: ['longlight_shore', 'ls_boot_in_the_planks'], fells: ['foxglove_fells', 'ff_the_dance_band'] }, 1);
    const { radio } = ENVIRONMENTS.find(({ id }) => id === 'foxglove_fells')!;
    const { name, dial } = radio.stations.find(({ id }) => id === 'fog_station')!;
    for (const here of [undefined, fells.campsites['fells'], fells.campsites['shore']]) {
      expect(between(fells, here)).toMatchObject([permit, { id: 'ff_the_dance_band', thing: { of: 'station', called: name, dial: `AM ${dial}` } }].sort((a, b) => order(a.id) - order(b.id)));
    }
    // And is told to whoever cannot see it.
    const html = passportMarkup(1, fells);
    for (const words of ['data-testid="passport-pressed"', 'A permit for Foxglove Fells, one night, stamped and never used.', 'AM 1278, written in by hand.']) expect(html).toContain(words);
  });

  it('keeps the stub a reader can find', () => {
    const { testIds } = passportPage(stamped, undefined, true);
    expect(Object.values(testIds)).toContain('passport-stub');
    expect(Object.values(testIds)).toContain('passport-add-code');
    expect(passportMarkup(1, stamped)).toContain('data-testid="passport-stub"');
  });
});

/*
 * The stamp, now that it is pressed rather than declared.
 *
 * "As drawn it is a border-radius" — and it was: a 76px div with a 50% radius
 * on it. The three properties the old SVG version was checked for are the same
 * three, read off the pixels instead of off the markup.
 */
describe('the passport stamp', () => {
  const mark = (id: string): PanelBuffer => {
    const buffer = new PanelBuffer(48, 48, 'paper');
    drawStamp(buffer, { x: 0, y: 0, width: 48, height: 48 }, { label: 'pine hollow', seed: stampSeed(id) });
    return buffer;
  };

  const ringRow = (buffer: PanelBuffer, y: number): string => {
    let row = '';
    for (let x = 0; x < buffer.width; x++) row += buffer.get(x, y) === 'stamp' ? '#' : '.';
    return row;
  };

  it('is inked rather than outlined', () => {
    const buffer = mark('stamp-golden');
    let inked = 0;
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) if (buffer.get(x, y) === 'stamp') inked += 1;
    expect(inked).toBeGreaterThan(60);
  });

  it('is broken along its ring rather than closed', () => {
    /*
     * A closed ring is a border however it is drawn. Read across the die's own
     * centre line: a ring with four gaps in it cannot put ink at both ends of
     * every row it crosses, and a mottled one cannot be solid anywhere.
     */
    const buffer = mark('stamp-first-light');
    const rows = [12, 24, 36].map((y) => ringRow(buffer, y));
    expect(rows.some((row) => !row.includes('#'))).toBe(false);
    expect(rows.every((row) => /#{6,}/.test(row))).toBe(false);
  });

  /* The same booklet, opened twice, is the same booklet. Everything variable
     about a stamp is a hash of its own id. */
  it('draws the same mark every time it is opened', () => {
    const once = mark('stamp-golden');
    const twice = mark('stamp-golden');
    for (let y = 0; y < 48; y++) expect(ringRow(twice, y)).toBe(ringRow(once, y));
    // And a different stamp is a different mark.
    expect(ringRow(mark('stamp-first-light'), 24)).not.toBe(ringRow(once, 24));
  });
});

/*
 * What is left of the stylesheet, now that no panel is made of it.
 *
 * This block used to check nine rules — the panel, the scrim, the frame and
 * its scroll region, the scrollbar, the mark at the cut, and the repainted
 * range input — and every one of them was checked *because it was shipped*,
 * not because anything used it. The last three panels that did moved into the
 * pixel buffer, nothing in `apps/web/src` referenced any of those selectors
 * afterwards, and the declarations went. Keeping the assertions would have
 * kept four hundred lines of dead CSS alive by making its removal a test
 * failure.
 *
 * Every claim they carried still has somewhere to live, and it is a better
 * place in each case:
 *
 *   THE CUT       `pixelPanel.test.ts` asserts the drawn dither's rectangle
 *                 and that it is reserved below the last line rather than
 *                 screened over it. A dither is legible at any two colours,
 *                 which is the whole reason it replaced a gradient that had
 *                 shipped three times ending on the colour the paper already
 *                 was.
 *   THE SLIDERS   still real `<input type="range">` elements, asserted above
 *                 against the mirrored DOM — which is the thing
 *                 `access.spec.ts` drives — rather than against a `::-webkit`
 *                 pseudo-element that only existed to repaint them.
 *   THE BEZEL     `never lets a page overhang the bezel` above, run against
 *                 all five panels at four insets, instead of a regex looking
 *                 for `calc(var(--sm-frame-inset))` in a padding shorthand.
 *
 * What remains here is the HUD's own layout, which is still CSS and still the
 * one place in this interface where a `grid-template-areas` is the right
 * answer.
 */
/*
 * Every word these five panels can print, checked against the font.
 *
 * `pixelPanel.test.ts` makes this argument once with a handful of literals and
 * calls it a guard rather than a feature; this is the guard pointed at the
 * copy that actually ships. It is not hypothetical — the multiplier readout
 * "×1.00" drew as a hollow missing-glyph box until the font grew U+00D7, and
 * it was found by somebody opening a picture. A converted panel arrives with a
 * few hundred new characters of prose in it (a terminal's small caps, a
 * fireside roster, a code reader's refusals), and one non-breaking space or
 * one accented letter anywhere in that is a box in the middle of a sentence
 * that nothing else in the suite would notice.
 */
describe('the copy all five panels ship', () => {
  const textOf = (block: PanelBlock): string[] => {
    switch (block.kind) {
      case 'heading':
      case 'body':
      case 'machine':
        return [block.text];
      case 'stamps':
        return block.marks.map((mark) => mark.label);
      case 'photos':
        return block.photos.map((photo) => photo.caption);
      case 'smores':
        return block.smores.flatMap(({ name, when }) => [name, when]);
      case 'aperture':
        return [block.label];
      case 'keys':
        return block.rows.flatMap((row) => [row.what, ...row.keys]);
      case 'controls':
        return block.controls.flatMap((control) => [
          control.label,
          ...(control.kind === 'slider' ? [control.readout] : []),
          ...(control.kind === 'text' ? [control.value, control.placeholder ?? ''] : []),
          ...('hint' in control && control.hint !== undefined ? [control.hint] : []),
        ]);
      default:
        return [];
    }
  };

  for (const [name] of PANELS) {
    it(`${name} has nothing in it the font cannot draw`, () => {
      const undrawable = new Set<string>();
      for (const block of blocksFor(name)) {
        for (const text of textOf(block)) {
          for (const character of text) {
            if (character !== '\n' && !hasGlyph(character)) undrawable.add(character);
          }
        }
      }
      expect([...undrawable], `${name} prints characters with no glyph`).toEqual([]);
    });
  }
});

describe('the stylesheet the HUD still depends on', () => {
  const rule = (selector: string): string => {
    const found = new RegExp(`${selector.replace(/[.[\]*>"=-]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(GLOBAL_CSS);
    expect(found, `no rule for ${selector}`).not.toBeNull();
    return found![1] as string;
  };

  /*
   * The overlays are gone from this sheet, and that is checked rather than
   * assumed: a rule left behind here is a rule somebody re-applies in six
   * months to a panel that is drawn now, and gets two rendering languages in
   * one window all over again.
   *
   * Comments are stripped first, and that is not a convenience — the sheet
   * still *names* every one of these, in the note that says where each of them
   * went. A check that could not tell a declaration from a sentence about a
   * declaration would force the removal to be silent, which is the opposite of
   * what four hundred deleted lines deserve.
   */
  it('has no panel material left in it at all', () => {
    const declarations = GLOBAL_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const selector of [
      '.sm-overlay',
      '.sm-panel',
      '.sm-panel-tall',
      '.sm-panel-scroll',
      '.sm-slider',
      '.sm-stamp',
      '.sm-close',
    ]) {
      expect(declarations, `${selector} is still shipped and nothing uses it`).not.toContain(selector);
    }
  });

  /*
   * Portrait put the words over the fire and landscape put them over the
   * status chips, and both came from the same thing: a column is as tall as
   * the sum of what is in it. The areas are named so the arrangement can
   * change without anything being moved.
   */
  it('lays the bottom of the frame out by area, and rearranges it by aspect', () => {
    const tall = rule('.sm-hud-bottom');
    expect(tall).toMatch(/display:\s*grid/);
    // Tall: the words are the last area, which is the bottom edge.
    expect(/grid-template-areas:\s*([^;]+);/.exec(tall)![1]!.trim().endsWith('"words"')).toBe(true);
    // And never further up than the corners come down, however tall those are.
    expect(tall).toMatch(/max-height:\s*100%/);
    expect(tall).toMatch(/overflow:\s*hidden/);
    expect(rule('.sm-hud-rest')).toMatch(/flex:\s*1 1 0/);
    expect(rule('.sm-hud-rest')).toMatch(/min-height:\s*0/);
    for (const area of ['words', 'stick', 'acts']) {
      expect(rule(`.sm-hud-${area}`)).toMatch(new RegExp(`grid-area:\\s*${area}`));
    }
    // What nobody can see until they have tabbed to it has no room to itself, and is in the way of nothing.
    expect(rule('.sm-hud-bite')).toMatch(/position:\s*absolute/);
    expect(rule('.sm-hud-bite')).toMatch(/pointer-events:\s*none/);
    expect(GLOBAL_CSS).not.toMatch(/"[^"\n]*\bbite\b[^"\n]*"/);
    // Wide: the words and the acts share a row, so the bottom of the frame is
    // as tall as the taller of them rather than as tall as both.
    const wide = /@media \(min-aspect-ratio: 1\/1\)\s*\{([\s\S]*?)\n  \}/.exec(GLOBAL_CSS);
    expect(wide, 'there is no wide arrangement').not.toBeNull();
    expect(wide![1]).toContain('"words acts"');
  });
});
