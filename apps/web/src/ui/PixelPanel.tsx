/**
 * Overlays that live in the pixel buffer, and the DOM that gives them meaning.
 *
 * This is the wiring `ui/pixel/panel.ts` describes in its header, written once
 * so that all five overlays — the Passport, Settings, the code reader, the
 * order terminal and the spoken survey — are one object rather than five that
 * drift. Read that header first; this file is its implementation and does not
 * repeat its arguments.
 *
 * Three things here exist only because the last three panels needed them, and
 * each is a seam rather than a special case:
 *
 *   A FIELD      `TextControl` and `onText`. A drawn well with a real
 *                `<input>` or `<textarea>` over it, and a block caret the
 *                canvas draws because the browser's own is inside an element
 *                at zero opacity and never reaches the screen.
 *   A WINDOW     `ApertureBlock` and `slot`. One rectangle on one panel that
 *                the game does not draw into, because what goes in it is a
 *                live camera and a lens is not printed matter. See `Scan.tsx`.
 *   A PLATE      `surface="plate"`. The terminal is a device readout rather
 *                than a page, which `pixel/panel.ts` anticipated with
 *                `drawPlate` before there was anything to draw on it.
 *
 * ## Why the overlays moved into the buffer at all
 *
 * The world is a 426x240 internal buffer upscaled by a whole number with
 * `image-rendering: pixelated`, quantised against a 4x4 Bayer matrix. The
 * overlays were browser-rendered DOM at device resolution: anti-aliased
 * Georgia and system sans, `rgba()` washes the compositor invents colours for,
 * `border-radius`, `linear-gradient`, `box-shadow`. Two rendering languages in
 * one window, and the shipped captures read as exactly what they were — a
 * browser dialog dropped on top of a game. Spec §6.2 is amended to record that
 * the field-journal *material* survives and the *medium* does not.
 *
 * ## The division, in one sentence each
 *
 *   THE CANVAS DRAWS   `drawPanel` into a buffer sized from the viewport and
 *                      the bezel, upscaled by a whole number.
 *   THE DOM MEANS      every heading, paragraph, stamp, print and control is a
 *                      real element, positioned exactly over the pixels that
 *                      stand for it, at `opacity: 0`.
 *   FOCUS IS MIRRORED  the DOM owns focus; `focusedId` tells the canvas where
 *                      to draw the ring.
 *
 * Everything mirrored is `opacity: 0` and nothing is `display: none`,
 * `visibility: hidden`, `aria-hidden` or clipped to a pixel. One rule, for two
 * audiences: a screen reader reads an element with a real box, and so does a
 * hit test. `SR_ONLY` from `styles.ts` is deliberately not used here — it is
 * for text nobody can point at, and every word on these panels is drawn
 * somewhere a player can point at it.
 *
 * ## The bezel
 *
 * `ui/Frame.tsx` draws a nine-slice rail over the edge of the viewport and
 * publishes its thickness as `--sm-frame-inset`. A panel that does not know
 * about it is a panel drawn partly under the rail — which is how the guidance
 * line lost its first character once already. The inset arrives as a prop from
 * `App` (which computes it for the HUD anyway) and falls back to reading that
 * custom property, and it is applied *in buffer pixels* before the panel
 * rectangle is chosen, so it reaches `toScreen` by construction rather than by
 * being remembered. It is also where the scrim stops: the rail stays lit, so
 * the thing you are still holding is still there while you read.
 *
 * ## Motion
 *
 * There is none, and that is the still path (§12). Nothing on a drawn panel
 * animates: the mottle, the scrim, the stamps and the cut mark are all
 * functions of position, never of time — there is no `requestAnimationFrame`
 * in this file and no clock reaches the drawing. The one thing that moves is
 * the page under a scroll, and that is a jump to a whole line rather than an
 * animation: `scroll-behavior` is never set to `smooth` here at any setting,
 * so there is nothing for reduced motion to turn off.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  bottom,
  canvasSurface,
  controlById,
  drawBevelBox,
  drawFocusRing,
  drawPanel,
  indexAt,
  insetRect,
  intrinsicHeight,
  intrinsicWidth,
  keepPlace,
  layoutPanel,
  panelTextMetrics,
  restAt,
  scrim,
  scrollExtent,
  toScreen,
  PLATE_SURFACE,
  type LaidOutBlock,
  type LaidOutControl,
  type PanelBlock,
  type PanelLayout,
  type PanelMetrics,
  type PanelSpec,
  type PanelSurface,
  type PhotoPixels,
  type Rect,
  type ScreenBox,
  type Typing,
} from './pixel/index.js';
import { offerDeviceLetters } from './pixel/deviceLetters.js';
import { useViewportSize } from '../pwa/viewport.js';
import { useDialog } from './useDialog.js';

offerDeviceLetters();

/* -------------------------------------------------------------------------- */
/* Sizing the buffer                                                          */
/* -------------------------------------------------------------------------- */

/**
 * The mid tier's internal height, which is the unit this game is drawn in. An
 * overlay pixel wants to be the same size as a world pixel.
 */
const WORLD_ROWS = 240;
/**
 * The narrowest buffer worth setting a page in, in buffer pixels.
 *
 * Thirty characters at 1x. Below that a wrapped paragraph is a column of
 * broken words. A portrait phone's *world* buffer is about 111 pixels across —
 * the aspect ratio times 240 — so on a phone the overlay deliberately takes a
 * smaller upscale than the world does rather than shipping an 18-character
 * measure. That is the one place the two buffers are allowed to disagree, and
 * it disagrees in the direction of being readable.
 */
const MIN_COLUMNS = 180;
const MIN_ROWS = 180;
/** Buffer pixels between the bezel and the page. */
const GUTTER = 3;
/** Characters of measure a page is allowed, at any type size. */
const MEASURE_CHARACTERS = 48;

export interface OverlayView {
  /** Whole screen pixels per buffer pixel. */
  readonly scale: number;
  /** The buffer. It covers the whole viewport, so nothing has to be moved. */
  readonly width: number;
  readonly height: number;
  /** Inside the bezel: where the scrim goes, and nothing outside it. */
  readonly frame: Rect;
  /** Inside the gutter: where a page may sit. */
  readonly area: Rect;
}

/**
 * How big the overlay buffer is for a viewport, and where a page may sit.
 *
 * Pure, exported and unit-tested: this is the arithmetic that decides whether
 * anybody can read the panel, and it is the arithmetic the bezel has to reach.
 */
export function overlayView(width: number, height: number, frameInset: number): OverlayView {
  const inset = Math.max(0, Math.round(frameInset));
  const availableWidth = Math.max(1, width - inset * 2);
  const availableHeight = Math.max(1, height - inset * 2);
  // What the world would use, so the page's pixels are the world's pixels...
  const worldScale = Math.max(1, Math.round(availableHeight / WORLD_ROWS));
  // ...unless that leaves too few columns to set a line of type in.
  const fitScale = Math.max(
    1,
    Math.min(Math.floor(availableWidth / MIN_COLUMNS), Math.floor(availableHeight / MIN_ROWS)),
  );
  const scale = Math.max(1, Math.min(worldScale, fitScale));
  const bufferWidth = Math.ceil(width / scale);
  const bufferHeight = Math.ceil(height / scale);
  const rail = Math.ceil(inset / scale);
  const frame: Rect = {
    x: rail,
    y: rail,
    width: Math.max(1, bufferWidth - rail * 2),
    height: Math.max(1, bufferHeight - rail * 2),
  };
  return {
    scale,
    width: bufferWidth,
    height: bufferHeight,
    frame,
    area: {
      x: frame.x + GUTTER,
      y: frame.y + GUTTER,
      width: Math.max(1, frame.width - GUTTER * 2),
      height: Math.max(1, frame.height - GUTTER * 2),
    },
  };
}

/**
 * The bezel's thickness, when nobody passed it in.
 *
 * `App` passes the number it already computes for the HUD, which is the
 * reliable route. This is the fallback for a panel mounted somewhere else, and
 * it reads the same custom property `.sm-overlay` does, so the two cannot
 * disagree about where the rail is.
 */
export function readFrameInset(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--sm-frame-inset');
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : 0;
}

/**
 * A page rectangle: as wide as the measure allows, as tall as it needs.
 *
 * A 471-pixel buffer would set a 78-character line, which is a wall rather
 * than a column. The cap scales with the type, so large print gets a
 * proportionally wider page instead of the same page with half the words on it.
 */
export function pageRect(
  area: Rect,
  blocks: readonly PanelBlock[],
  scale: number,
  metrics: Partial<PanelMetrics>,
  snug = false,
): Rect {
  const inset = 1 + 2 + (metrics.padding ?? 4 * scale);
  const widest = Math.min(area.width, MEASURE_CHARACTERS * 6 * scale + inset * 2);
  const width = snug ? Math.min(widest, intrinsicWidth({ rect: { ...area, width: widest }, blocks, scale, metrics })) : widest;
  const wanted = intrinsicHeight({ rect: { ...area, width }, blocks, scale, metrics });
  const height = Math.min(area.height, wanted);
  return {
    x: area.x + Math.floor((area.width - width) / 2),
    y: area.y + Math.floor((area.height - height) / 2),
    width,
    height: Math.max(1, height),
  };
}

/**
 * Everything about where a page goes, in one place.
 *
 * Exported because it is the *only* place: `tools/pixel/proof.mjs` and the
 * offline sheets rasterise these panels outside a browser, and a proof that
 * computes its own geometry is a proof of something nobody ships. The
 * component below calls this and so does the sheet, so a page that reads badly
 * on the sheet reads badly on the screen for the same reason.
 */
export function overlayPage(
  viewportWidth: number,
  viewportHeight: number,
  frameInset: number,
  blocks: readonly PanelBlock[],
  textScale: number,
): { view: OverlayView; spec: PanelSpec } {
  const view = overlayView(viewportWidth, viewportHeight, frameInset);
  const type = typeOn(view, textScale);
  // With room above it for the tab.
  const area = { ...view.area, y: view.area.y + TAB_UP - 2, height: Math.max(1, view.area.height - TAB_UP + 2) };
  return { view, spec: { rect: pageRect(area, blocks, type.scale, type.metrics), blocks, scale: type.scale, metrics: type.metrics } };
}

/**
 * `base` rises when a buffer pixel is only one screen pixel across, which
 * happens in a small window: at 1x a five-pixel letter is five screen pixels,
 * and that is not type, it is a texture.
 */
const typeOn = (view: OverlayView, textScale: number): ReturnType<typeof panelTextMetrics> => panelTextMetrics(textScale, view.scale <= 1 ? 2 : 1);

/** What else there is on the screen that a note is not to lie over, in CSS pixels: in the corners, and under their thumbs. */
export interface KeepClear {
  readonly corners: readonly Edges[];
  readonly thumbs: readonly Edges[];
}

type Edges = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };

/**
 * Where a note goes: in the corner of the frame, clear of whatever there is to
 * press, where a dialog is a place you have been taken to and sits in the middle
 * of it.
 *
 * What puts it away again is one of the buttons under their thumb, and the pad is
 * what they walk with while it is up and its arrows turn, so it is never over
 * those. Where there is no room in the corner for all of it, it is over what is in
 * the corners, which nobody needs for as long as they are reading it; and where
 * that is not enough either it is beside the pad. It took three fifths of the
 * frame whatever was there, and on a small telephone the button for putting it
 * away was under it.
 */
export function notePage(
  viewportWidth: number,
  viewportHeight: number,
  frameInset: number,
  blocks: readonly PanelBlock[],
  textScale: number,
  { corners, thumbs }: KeepClear,
): { view: OverlayView; spec: PanelSpec } {
  const view = overlayView(viewportWidth, viewportHeight, frameInset);
  const { scale, metrics } = typeOn(view, textScale);
  const [above, below] = [corners, thumbs].map((all) =>
    all.map(({ left, top, right, bottom: foot }) => ({
      left: Math.floor(left / view.scale) - GUTTER,
      top: Math.floor(top / view.scale) - GUTTER,
      right: Math.ceil(right / view.scale) + GUTTER,
      bottom: Math.ceil(foot / view.scale) + GUTTER,
    })),
  ) as [Edges[], Edges[]];
  let best: { spec: PanelSpec; shows: number } | null = null;
  const beside = below.map(({ right }) => ({ ...view.area, x: right, width: view.area.x + view.area.width - right }));
  const inAll = (areas: readonly Rect[]): Rect[][] => [[...above, ...below], below].map((taken) => areas.flatMap((area) => roomsIn(area, taken)));
  for (const rooms of [...inAll([view.area]), ...inAll(beside)]) {
    for (const room of rooms) {
      const spec: PanelSpec = { rect: { ...pageRect(room, blocks, scale, metrics, true), x: room.x, y: room.y }, blocks, scale, metrics };
      const { cut, content, contentHeight } = layoutPanel(spec);
      const shows = cut === null ? 1 : (cut.y - content.y) / contentHeight;
      // The most of it, and then in the fewest rows.
      if (best === null || shows > best.shows || (shows === best.shows && spec.rect.height < best.spec.rect.height)) best = { spec, shows };
    }
    if (best?.shows === 1) break;
  }
  return { view, spec: best?.spec ?? { rect: view.area, blocks, scale, metrics } };
}

/** Every place at the left of it that has none of those in it, as large as it can be, from the top down. */
function roomsIn(area: Rect, taken: readonly Edges[]): Rect[] {
  const rooms: Rect[] = [];
  const end = area.x + area.width;
  for (const y of [area.y, ...taken.map((one) => one.bottom).sort((a, b) => a - b)]) {
    for (const right of [end, ...taken.map(({ left }) => Math.min(end, left)).sort((a, b) => b - a)]) {
      const foot = Math.min(bottom(area), ...taken.filter((one) => one.left < right && one.right > area.x && one.bottom > y).map(({ top }) => top));
      if (y >= area.y && right > area.x && foot > y) rooms.push({ x: area.x, y, width: right - area.x, height: foot - y });
    }
  }
  return rooms;
}

/* -------------------------------------------------------------------------- */
/* The close mark                                                             */
/* -------------------------------------------------------------------------- */

/**
 * The canvas, resized and cleared, as a `PanelSurface`.
 *
 * Setting `width` clears a canvas, so it is only assigned when it has actually
 * changed — otherwise every redraw would be a reallocation, which on a phone
 * turning in somebody's hand is a reallocation a frame.
 */
function paint(canvas: HTMLCanvasElement | null, view: OverlayView): PanelSurface | null {
  if (canvas === null) return null;
  if (canvas.width !== view.width) canvas.width = view.width;
  if (canvas.height !== view.height) canvas.height = view.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return null;
  ctx.clearRect(0, 0, view.width, view.height);
  return canvasSurface(ctx, view.width, view.height);
}

/** How far the way out stands up from the page, and how far out to the side. */
const TAB_UP = 5;
const TAB_OUT = 3;

/**
 * Where the way out sits: a tab on the page's top right-hand corner.
 *
 * On the corner and not in it. It used to be inside the page, which had to
 * start lower to clear it; that worked for the first line of a page and for no
 * other, so once a page was turned the ring round this took the end off
 * whatever number was up there. It stops short of the first line by the width
 * of that ring now, wherever the page has got to.
 */
export function closeRect(panel: Rect, scale: number): Rect {
  const size = TAB_UP + 4 * scale;
  return { x: panel.x + panel.width - size + TAB_OUT, y: panel.y - TAB_UP, width: size, height: size };
}

/** The X, drawn rather than set, and big enough to be one. */
export function drawCloseMark(surface: PanelSurface, area: Rect): void {
  drawBevelBox(surface, area, 'paper', 'out', 'ink');
  const inset = 2;
  const span = area.width - inset * 2;
  const thick = Math.max(1, Math.round(span / 5));
  for (let i = 0; i < span; i++) {
    const wide = Math.min(thick, span - i);
    surface.fill(area.x + inset + i, area.y + inset + i, wide, 1, 'ink');
    surface.fill(area.x + inset + i, area.y + area.height - 1 - inset - i, wide, 1, 'ink');
  }
}

/* -------------------------------------------------------------------------- */
/* The mirrored DOM                                                           */
/* -------------------------------------------------------------------------- */

/** What a real `<input type="range">` needs that the drawing does not. */
export interface SliderMirror {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  /**
   * What a screen reader should say, when that differs from what the page
   * prints. `Settings.tsx` argues this at length: "×1.00" is the right mark on
   * paper and the wrong sentence in an ear.
   */
  readonly spoken?: string;
}

/** Invisible, present, and pointed at. Never `display: none`. */
const MIRROR: React.CSSProperties = {
  position: 'absolute',
  margin: 0,
  padding: 0,
  border: 0,
  background: 'transparent',
  color: 'transparent',
  opacity: 0,
  font: 'inherit',
  appearance: 'none',
  WebkitAppearance: 'none',
};

const PROSE: React.CSSProperties = {
  ...MIRROR,
  pointerEvents: 'none',
  userSelect: 'none',
  overflow: 'hidden',
  whiteSpace: 'pre-wrap',
  lineHeight: 1,
  fontSize: 8,
};

function boxStyle(rect: Rect, scale: number, base: React.CSSProperties): React.CSSProperties {
  const box = toScreen(rect, { scale });
  return {
    ...base,
    left: box.left,
    top: box.top,
    width: Math.max(1, box.width),
    height: Math.max(1, box.height),
  };
}

/**
 * One block's semantics, as the element a reader would have expected.
 *
 * The canvas has one node in the accessibility tree and it is the canvas, so
 * this is the entire Passport as far as a screen reader is concerned. It is
 * not a summary of the page — it is the page, in document order, with the
 * headings that let somebody skim it and nothing that is only decoration.
 */
function semanticsFor(
  block: LaidOutBlock,
  rect: Rect,
  scale: number,
  testId: string | undefined,
): React.ReactNode {
  const source = block.block;
  const attrs = {
    style: boxStyle(rect, scale, PROSE),
    ...(testId === undefined ? {} : { 'data-testid': testId }),
  };
  switch (source.kind) {
    case 'heading':
      return (source.level ?? 2) === 1 ? (
        <h1 {...attrs}>{source.text}</h1>
      ) : (
        <h2 {...attrs}>{source.text}</h2>
      );
    case 'body': {
      /*
       * A paragraph unless it is a channel.
       *
       * The fire's log and the code reader's verdict both change while nobody
       * is looking at them and nobody's focus has moved, and §12's rule is
       * that nothing is delivered through one channel only. A live region is
       * the DOM's whole answer to that, and it has to be a real one — the
       * drawn page is the other channel, not a substitute for this one.
       */
      const extra = {
        ...(source.live === undefined ? {} : { 'aria-live': source.live, 'aria-atomic': 'false' as const }),
        ...(source.role === undefined ? {} : { role: source.role }),
        ...(source.label === undefined ? {} : { 'aria-label': source.label }),
        ...Object.fromEntries(
          Object.entries(source.data ?? {}).map(([key, value]) => [`data-${key}`, value]),
        ),
      };
      // A `<div>` when it carries a role of its own; `role="log"` on a
      // paragraph is a paragraph pretending, and the role wins over the tag.
      return source.role === undefined ? (
        <p {...attrs} {...extra}>
          {source.text}
        </p>
      ) : (
        <div {...attrs} {...extra}>
          {source.text}
        </div>
      );
    }
    case 'machine':
      return <p {...attrs}>{source.text}</p>;
    case 'stamps':
      return (
        <ul {...attrs}>
          {source.marks.map((mark) => (
            <li key={mark.id}>{mark.label}</li>
          ))}
        </ul>
      );
    case 'photos':
      return (
        <ul {...attrs}>
          {source.photos.map((photo) => (
            <li key={photo.id}>{photo.caption}</li>
          ))}
        </ul>
      );
    case 'smores':
      return (
        <ul {...attrs}>
          {source.smores.map((smore) => (
            <li key={smore.id}>{smore.said}</li>
          ))}
        </ul>
      );
    case 'pressed':
      return (
        <ul {...attrs}>
          {source.things.map(({ id, said }) => (
            <li key={id}>{said}</li>
          ))}
        </ul>
      );
    case 'places':
      return <p {...attrs}>{source.said}</p>;
    case 'keys':
      return (
        <ul {...attrs}>
          {source.rows.map((row) => (
            <li key={row.what}>{`${row.what}: ${row.keys.map((key) => KEY_NAMES[key] ?? key).join(', ')}`}</li>
          ))}
        </ul>
      );
    default:
      return null;
  }
}

/** What a key is called, where what is printed on it cannot be read out. */
const KEY_NAMES: Readonly<Record<string, string>> = {
  '←': 'left arrow',
  '→': 'right arrow',
  '↑': 'up arrow',
  '↓': 'down arrow',
  '[': 'left bracket',
  ']': 'right bracket',
};

/** Rows of the drawn window that stay clear round what is put in it. */
const RETICLE = 4;

/**
 * The caller's own element, in the window drawn for it.
 *
 * Inside the reticle rather than over it: the corners are the instrument, and
 * they are drawn on the canvas underneath.
 */
function windowOnto(
  block: LaidOutBlock,
  rect: Rect,
  scale: number,
  slot: PixelPanelProps['slot'],
): React.ReactNode {
  const glass = insetRect(rect, RETICLE);
  return (
    <div
      role="img"
      aria-label={block.block.kind === 'aperture' ? block.block.label : undefined}
      style={boxStyle(glass, scale, { position: 'absolute', overflow: 'hidden' })}
    >
      {slot?.(block.id, toScreen(glass, { scale }))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Scrolling                                                                  */
/* -------------------------------------------------------------------------- */

interface PageScroller {
  readonly layout: PanelLayout;
  readonly ref: React.RefObject<HTMLDivElement | null>;
  /** Spread onto the scrolling element. */
  readonly handlers: {
    readonly onScroll: () => void;
    readonly onTouchStart: () => void;
    readonly onTouchEnd: (event: React.TouchEvent) => void;
    readonly onTouchCancel: (event: React.TouchEvent) => void;
  };
  /** Rest on an offset the caller has already worked out. */
  readonly restOn: (offset: number) => void;
}

/** How long a page is still before it counts as having stopped, in ms. */
const SETTLE_MS = 90;

/**
 * A DOM scroller that comes to rest on a row, and the page as it then is.
 *
 * The DOM scroller is the authority — it has to be, because that is what a
 * trackpad, a screen reader's own scrolling and focus all drive — and the
 * drawing starts at a row's top edge, so between the two there is up to a row
 * of disagreement while a scroll is in flight. That is invisible in motion and
 * intolerable at rest: a checkbox whose hit target is a line above its own
 * picture is worse than no picture at all.
 *
 * So the page is put on a row when it has *stopped*, and never while a finger
 * is still on it. Doing it on every event would kill momentum on a phone. And
 * when the page is laid out again — other type, another window, somebody gone
 * from the fire — the two are lined up again at once, because nothing scrolls
 * then to do it for them.
 */
function usePageScroll(
  spec: PanelSpec,
  scale: number,
  inUse: string | null,
  pressed?: { readonly current: boolean },
): PageScroller {
  const ref = useRef<HTMLDivElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touched = useRef(false);
  /** The row the page last rested on. */
  const rest = useRef(0);
  const [scrollTop, setScrollTop] = useState(0);
  const layout = useMemo(() => layoutPanel({ ...spec, scrollTop }), [spec, scrollTop]);
  const drawn = useRef({ spec, scale, layout });

  const restOn = useCallback(
    (offset: number) => {
      const node = ref.current;
      rest.current = offset;
      if (node !== null && Math.abs(node.scrollTop - offset * scale) > 0.5) node.scrollTop = offset * scale;
      setScrollTop(offset);
    },
    [scale],
  );

  const settle = useCallback(() => {
    const node = ref.current;
    if (node === null || touched.current) return;
    restOn(restAt(drawn.current.layout.scroll, node.scrollTop / scale, rest.current));
  }, [restOn, scale]);

  // Nor under a button. Pressed while the wheel was still running down, the
  // page came to rest between the press and the release, the release landed on
  // the row above, and the tick box had not been ticked.
  const settleSoon = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => (pressed?.current ? settleSoon() : settle()), SETTLE_MS);
  }, [settle, pressed]);

  const onScroll = useCallback(() => {
    const node = ref.current;
    if (node === null) return;
    setScrollTop(node.scrollTop / scale);
    settleSoon();
  }, [settleSoon, scale]);

  const onTouchEnd = useCallback(
    (event: React.TouchEvent) => {
      touched.current = event.touches.length > 0;
      settleSoon();
    },
    [settleSoon],
  );

  useLayoutEffect(() => {
    const before = drawn.current;
    drawn.current = { spec, scale, layout };
    if (before.spec === spec && before.scale === scale) return;
    const to = keepPlace(before.layout, layout, inUse);
    // Left alone if nothing has moved: a page being scrolled is given new
    // words several times a second, and must not be stopped by them.
    if (before.scale === scale && to === before.layout.scroll.top) return;
    restOn(to);
  }, [spec, scale, layout, inUse, restOn]);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const handlers = useMemo(
    () => ({
      onScroll,
      onTouchStart: () => {
        touched.current = true;
      },
      onTouchEnd,
      onTouchCancel: onTouchEnd,
    }),
    [onScroll, onTouchEnd],
  );
  return { layout, ref, handlers, restOn };
}

/** The scroll viewport: the content box, less the band the cut mark reserves. */
function scrollport(layout: PanelLayout): Rect {
  return {
    x: layout.content.x,
    y: layout.content.y,
    width: layout.content.width,
    height: layout.scroll.height,
  };
}

/** A drawn rectangle back in the page's own coordinates, where the DOM lives. */
function pageCoords(layout: PanelLayout, rect: Rect): Rect {
  return {
    x: rect.x - layout.content.x,
    y: rect.y - layout.content.y + layout.scroll.top,
    width: rect.width,
    height: rect.height,
  };
}

/* -------------------------------------------------------------------------- */
/* The modal panel                                                            */
/* -------------------------------------------------------------------------- */

export interface PixelPanelProps {
  /** The dialog's accessible name. */
  readonly label: string;
  /** The close button's accessible name: "Close settings". */
  readonly closeLabel: string;
  readonly blocks: readonly PanelBlock[];
  readonly textScale: number;
  /** Drops the paper's printed screen, which is the first thing to go when
      the contrast budget is being spent on the type. */
  readonly highContrast?: boolean;
  /** The bezel, from `bezelInset`. Falls back to `--sm-frame-inset`. */
  readonly frameInset?: number;
  readonly onClose: () => void;
  readonly onButton?: (id: string) => void;
  readonly onCheckbox?: (id: string, checked: boolean) => void;
  readonly onSlider?: (id: string, value: number) => void;
  /** A `text` control changed. The caller owns the value; this is a report. */
  readonly onText?: (id: string, value: string) => void;
  /**
   * Enter was pressed in a single-line field.
   *
   * The code reader and the fire were both `<form onSubmit>` before this, and
   * pressing Enter in the field is how anybody actually sends either one. A
   * drawn panel has no form to submit, so the key is carried explicitly rather
   * than lost — which is §12's keyboard path for the two verbs on this panel
   * that a player uses most.
   */
  readonly onSubmit?: (id: string) => void;
  readonly sliders?: Readonly<Record<string, SliderMirror>>;
  /** `data-testid` for a block or a control, by id. */
  readonly testIds?: Readonly<Record<string, string>>;
  /** The bytes of one photograph. See `DrawPanelOptions.photo`. */
  readonly photo?: (id: string) => PhotoPixels | undefined;
  /**
   * The one thing on a drawn panel the game did not draw.
   *
   * Called for each `aperture` block with the screen rectangle the layout gave
   * it, so the caller can put a real element inside the drawn window — the
   * code reader's `<video>`, and nothing else so far. The kit owns the
   * geometry, which is what stops the instrument and the lens drifting apart.
   */
  readonly slot?: (id: string, box: ScreenBox) => React.ReactNode;
  /**
   * A device readout rather than a page.
   *
   * The terminal is the only one. `panel.ts` has carried `drawPlate` for it
   * since the kit was written, and `styles.ts` drew the same line for the HUD:
   * paper is for a booklet you have stopped to read, and a cream card is the
   * wrong object for an appliance printing an order at you.
   */
  readonly surface?: 'paper' | 'plate';
}

export function PixelPanel(props: PixelPanelProps): React.ReactElement {
  const dialog = useDialog();
  const viewport = useViewportSize();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const [typing, setTyping] = useState<Typing | null>(null);

  /*
   * Whether a pointer is pressed on this panel, and the type size it is held at.
   *
   * Nothing moves under a finger. `reveal` runs on focus, and a click focuses
   * before it completes, so a page that scrolled then would slide the control
   * out between press and release and the browser would send no click at all.
   * And the text size is a slider on this very page: dragged past the point
   * where the type doubles, the page grew, the track was somewhere else under
   * the same finger, and the size flickered between the two. So the page keeps
   * its type while it is held and is set in the new one when it is let go.
   */
  const pointerHeld = useRef(false);
  /*
   * And which control it is on, because that one stays pressable.
   *
   * What is not drawn cannot be pressed, and what is drawn is worked out when
   * the page hears that it has been scrolled, which is a picture later. On a
   * slow machine a press fits in between: the row went out from under it, the
   * release landed on the page behind, and the tick box had not been ticked.
   */
  const [pressed, setPressed] = useState<string | null>(null);
  const wantedType = useRef(props.textScale);
  const [typeSize, setTypeSize] = useState(props.textScale);
  useLayoutEffect(() => {
    wantedType.current = props.textScale;
    if (!pointerHeld.current) setTypeSize(props.textScale);
  }, [props.textScale]);
  /*
   * Released on the window, not on the panel: a press that starts on a control
   * and ends outside it never delivers its `pointerup` to this subtree, and
   * the flag would stay set. The type follows a moment later, after the click
   * that a tap is about to become has landed on what was tapped.
   */
  useEffect(() => {
    let later: ReturnType<typeof setTimeout> | null = null;
    const release = (): void => {
      if (!pointerHeld.current) return;
      pointerHeld.current = false;
      if (later !== null) clearTimeout(later);
      later = setTimeout(() => {
        if (pointerHeld.current) return;
        setTypeSize(wantedType.current);
        setPressed(null);
      }, 120);
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    return () => {
      if (later !== null) clearTimeout(later);
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
    };
  }, []);

  const inset = props.frameInset ?? readFrameInset();
  const page = useMemo(
    () => overlayPage(viewport.width, viewport.height, inset, props.blocks, typeSize),
    [viewport.width, viewport.height, inset, props.blocks, typeSize],
  );
  const { view } = page;
  const spec = useMemo(() => ({ ...page.spec, typing }), [page, typing]);

  const scroll = usePageScroll(spec, view.scale, focusedId, pointerHeld);
  const { layout, restOn } = scroll;
  const close = useMemo(() => closeRect(layout.panel, layout.metrics.scale), [layout]);

  /* ---------------------------------------------------------------------- */
  /* Drawing                                                                */
  /* ---------------------------------------------------------------------- */

  // Before the browser shows anything, so the picture and the real controls
  // over it are never a frame apart.
  useLayoutEffect(() => {
    const surface = paint(canvasRef.current, view);
    if (surface === null) return;
    // The scrim stops at the rail rather than covering it. The bezel is
    // furniture, not world, and an overlay that dims the object you are
    // holding is a browser dialog by another name.
    scrim(surface, view.frame);
    drawPanel(surface, layout, {
      focusedId,
      ...(props.surface === 'plate' ? PLATE_SURFACE : {}),
      // High contrast still wins over the surface: it drops the printed screen
      // (a plate has none anyway) and pulls the soft voice up to the body one.
      ...(props.highContrast === true ? { screen: null, highContrast: true } : {}),
      ...(props.photo === undefined ? {} : { photo: props.photo }),
    });
    drawCloseMark(surface, close);
    if (focusedId === 'close') drawFocusRing(surface, close);
    /*
     * Redrawn when something it draws has changed, and not otherwise.
     *
     * The world is still running behind the scrim, so `App` re-renders while
     * this panel is open — several times a second, more when the fire is
     * lively. An effect with no dependency list would repaint a few hundred
     * thousand pixels every one of those renders to produce an identical
     * picture. `layout` is memoised on the spec and the scroll offset, so this
     * fires on a scroll, a resize, a setting, a focus move, and nothing else.
     */
  }, [view, layout, close, focusedId, props.highContrast, props.photo, props.surface]);

  /**
   * Bring a control onto the page when it takes focus.
   *
   * A control below the cut is drawn nowhere, so a focus ring around it would
   * be a ring around nothing and a keyboard player would be operating a
   * setting they cannot see. `layoutPanel` is pure, so the check is to lay the
   * page out again at a candidate offset and ask whether the control came out
   * visible — no measuring, no guessing at line heights, no second copy of the
   * flow rules anywhere.
   */
  const reveal = useCallback(
    (id: string) => {
      const target = controlById(layout, id);
      if (target === undefined || target.visible) return;
      const flowTop = target.rect.y - layout.content.y + layout.scroll.top;
      for (const candidate of [Math.max(0, flowTop - layout.metrics.lineHeight * 2), flowTop]) {
        const probe = layoutPanel({ ...spec, scrollTop: candidate });
        if (controlById(probe, id)?.visible !== true) continue;
        restOn(probe.scroll.top);
        return;
      }
    },
    [layout, spec, restOn],
  );

  /*
   * A control that goes away while it is in use hands over to the one that
   * took its place, or a keyboard is left pointing at nothing at all.
   */
  const order = useRef<readonly string[]>([]);
  useLayoutEffect(() => {
    const was = order.current;
    const ids = layout.blocks.flatMap((block) => block.controls.map((control) => control.id));
    order.current = ids;
    if (focusedId === null || focusedId === 'close' || ids.includes(focusedId)) return;
    const next = ids[Math.min(Math.max(0, was.indexOf(focusedId)), ids.length - 1)];
    const element = scroll.ref.current?.querySelector<HTMLElement>(`[data-control="${next ?? ''}"]`);
    (element ?? scroll.ref.current)?.focus({ preventScroll: true });
    if (document.activeElement !== element) setFocusedId(null);
  }, [layout, focusedId, scroll.ref]);

  /* ---------------------------------------------------------------------- */
  /* The document                                                           */
  /* ---------------------------------------------------------------------- */

  const focus = (id: string) => () => {
    setFocusedId(id);
    if (!pointerHeld.current) reveal(id);
  };
  /** Where the real field's caret is, for the drawn one. */
  const follow = (id: string, field: HTMLInputElement | HTMLTextAreaElement): void => {
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    const back = field.selectionDirection === 'backward';
    const next = { id, caret: back ? start : end, anchor: back ? end : start };
    setTyping((was) =>
      was !== null && was.id === id && was.caret === next.caret && was.anchor === next.anchor ? was : next,
    );
  };
  /*
   * A click puts the caret by the letters that are drawn.
   *
   * The browser puts it by the letters in its own invisible field, which are
   * another size in another font.
   */
  const point = (control: LaidOutControl, event: React.MouseEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
    const field = event.currentTarget;
    if (field.selectionStart !== field.selectionEnd || (control.typed ?? []).length === 0) return;
    const box = field.getBoundingClientRect();
    const x = control.control.x + (event.clientX - box.left) / view.scale;
    const y = control.control.y + (event.clientY - box.top) / view.scale;
    let hit = control.typed![0]!;
    for (const shown of control.typed!) if (shown.rect.y <= y) hit = shown;
    const index = indexAt(hit.line, x - hit.rect.x);
    field.setSelectionRange(index, index);
    follow(control.id, field);
  };
  const blur = (): void => {
    setFocusedId(null);
    setTyping(null);
  };
  const stop = (event: React.MouseEvent): void => event.stopPropagation();

  return (
    <div
      role="dialog"
      aria-label={props.label}
      // Clicking the scrim is clicking away from the page, which is what the
      // CSS overlay did and what a player who opened this by accident expects.
      onClick={props.onClose}
      onPointerDownCapture={(event) => {
        pointerHeld.current = true;
        const row = (event.target as Element).closest('label, button');
        const control = row?.matches('[data-control]') ? row : row?.querySelector('[data-control]');
        setPressed(control?.getAttribute('data-control') ?? null);
      }}
      style={{ position: 'fixed', inset: 0, zIndex: 40, overflow: 'hidden' }}
      {...dialog.props}
    >
      <PanelCanvas ref={canvasRef} view={view} />

      {/*
        The way out, first in the document.

        Before the scroll region and outside it, which `useDialog` relies on to
        land focus somewhere sensible and `overlay-panels.test.ts` has asserted
        since this panel was CSS: a booklet this long is read to the end, and
        the way to shut it used to scroll off the top with the cover.
      */}
      <button
        type="button"
        aria-label={props.closeLabel}
        onClick={(event) => {
          event.stopPropagation();
          props.onClose();
        }}
        // Whoever is on a keyboard is shown where they are. Opening a page with
        // a mouse puts them here too, and a ring they did not ask for is noise.
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) focus('close')();
        }}
        onBlur={blur}
        style={{
          ...boxStyle(close, view.scale, MIRROR),
          /*
           * Grown to a thumb, concentrically.
           *
           * The drawn mark is nine buffer pixels, which at a 2x upscale is
           * eighteen screen pixels and not something anybody hits on a phone.
           * `panel.ts` forbids mirroring a control *somewhere else* — a target
           * that disagrees with the picture — and this does not: the picture
           * stays inside the target and centred in it, which is what every
           * platform's minimum tap size means in the first place.
           */
          minWidth: 24,
          minHeight: 24,
          transform: 'translate(-50%, -50%)',
          marginLeft: (close.width * view.scale) / 2,
          marginTop: (close.height * view.scale) / 2,
          cursor: 'pointer',
          pointerEvents: 'auto',
          zIndex: 2,
        }}
      />

      {/*
        The page's own box.

        It takes the pointer, so a click on the page is not a click on the
        scrim behind it — and it is the element that stands for "the panel" to
        anything measuring where the panel is. `mobile.spec.ts` reads its
        rectangle to prove a settings sheet fits on an iPhone SE; there is no
        `.sm-panel` to measure any more, and a canvas that covers the whole
        viewport would answer that question with the viewport.
      */}
      <div
        data-testid="pixel-panel"
        onClick={stop}
        style={{ ...boxStyle(layout.panel, view.scale, { position: 'absolute' }), pointerEvents: 'auto' }}
      />

      <div
        ref={scroll.ref}
        {...scroll.handlers}
        onClick={stop}
        role="group"
        aria-label={`${props.label}, page`}
        // Focusable because it scrolls. A region a mouse can scroll and a
        // keyboard cannot is a region with content nobody can reach (§12), and
        // the browser gives arrow keys and Page Down to a focusable scroller
        // for free.
        tabIndex={0}
        style={{
          ...boxStyle(scrollport(layout), view.scale, { position: 'absolute' }),
          overflowY: 'auto',
          overflowX: 'hidden',
          // The campsite is behind this. Reaching the end of a page should not
          // then start moving the world.
          overscrollBehavior: 'contain',
          // No scrollbar: the dithered cut mark is the drawn evidence that the
          // page goes on, and a browser scrollbar over a pixel panel is the one
          // piece of chrome that cannot be drawn in this language.
          scrollbarWidth: 'none',
          pointerEvents: 'auto',
          outline: 'none',
        }}
      >
        <div style={{ position: 'relative', height: scrollExtent(layout) * view.scale }}>
          {layout.blocks.map((block) => (
            <div key={block.id}>
              {block.kind === 'aperture'
                ? windowOnto(block, pageCoords(layout, block.rect), view.scale, props.slot)
                : block.controls.length === 0
                ? semanticsFor(block, pageCoords(layout, block.rect), view.scale, props.testIds?.[block.id])
                : block.controls.map((control) => {
                    const row = toScreen(pageCoords(layout, control.rect), { scale: view.scale });
                    const chrome = toScreen(pageCoords(layout, control.control), { scale: view.scale });
                    const testId = props.testIds?.[control.id];
                    // What is not drawn cannot be pressed. The scroller goes on
                    // a little below the last row there was room for.
                    const pointerEvents = control.visible || control.id === pressed ? 'auto' : 'none';
                    const inner: React.CSSProperties = {
                      ...MIRROR,
                      left: chrome.left - row.left,
                      top: chrome.top - row.top,
                      width: Math.max(1, chrome.width),
                      height: Math.max(1, chrome.height),
                      cursor: 'pointer',
                      pointerEvents,
                    };
                    if (control.kind === 'button') {
                      return (
                        <button
                          key={control.id}
                          type="button"
                          data-control={control.id}
                          {...(testId === undefined ? {} : { 'data-testid': testId })}
                          {...(control.pressed === undefined ? {} : { 'aria-pressed': control.pressed })}
                          disabled={control.disabled === true}
                          onClick={() => props.onButton?.(control.id)}
                          onFocus={focus(control.id)}
                          onBlur={blur}
                          style={{
                            ...inner,
                            left: row.left,
                            top: row.top,
                            width: Math.max(1, row.width),
                            height: Math.max(1, row.height),
                            cursor: control.disabled === true ? 'default' : 'pointer',
                          }}
                        >
                          {control.label}
                        </button>
                      );
                    }
                    if (control.kind === 'text') {
                      /*
                       * A real field, over the drawn well.
                       *
                       * `<textarea>` when the well is more than one line deep
                       * and `<input>` when it is one, because that is the
                       * difference a player can feel: Enter sends a line at the
                       * fire and adds one to a pasted code. Both are inside a
                       * `<label>` for the same reason every other control here
                       * is — `access.spec.ts` reads the label's own text, and
                       * `redeem.spec.ts` fills this by test id.
                       */
                      const field: React.CSSProperties = {
                        ...inner,
                        // A caret the browser draws at device resolution would
                        // be the one anti-aliased thing on the panel, and it
                        // sits *inside* an element at zero opacity anyway. The
                        // drawn block caret is the one a player sees.
                        caretColor: 'transparent',
                        resize: 'none',
                        overflow: 'hidden',
                        lineHeight: 1,
                        fontSize: 8,
                      };
                      const shared = {
                        'data-control': control.id,
                        ...(testId === undefined ? {} : { 'data-testid': testId }),
                        ...(control.maxLength === undefined ? {} : { maxLength: control.maxLength }),
                        ...(control.inputMode === undefined ? {} : { inputMode: control.inputMode }),
                        ...(control.placeholder === undefined ? {} : { placeholder: control.placeholder }),
                        value: control.value ?? '',
                        disabled: control.disabled === true,
                        spellCheck: false,
                        autoCapitalize: 'off',
                        autoCorrect: 'off',
                        onFocus: focus(control.id),
                        onBlur: blur,
                        onSelect: (event: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                          follow(control.id, event.currentTarget),
                        onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                          follow(control.id, event.target);
                          props.onText?.(control.id, event.target.value);
                        },
                        onClick: (event: React.MouseEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                          point(control, event),
                        style: field,
                      } as const;
                      return (
                        <label
                          key={control.id}
                          style={{
                            ...PROSE,
                            left: row.left,
                            top: row.top,
                            width: Math.max(1, row.width),
                            height: Math.max(1, row.height),
                            pointerEvents,
                            cursor: 'text',
                          }}
                        >
                          {(control.rows ?? 1) > 1 ? (
                            <textarea {...shared} rows={control.rows ?? 1} />
                          ) : (
                            <input
                              {...shared}
                              type="text"
                              onKeyDown={(event) => {
                                // The Enter that accepts a word in an input
                                // method (229 is Safari's name for it) is part
                                // of writing the line and does not send it.
                                if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return;
                                event.preventDefault();
                                props.onSubmit?.(control.id);
                              }}
                            />
                          )}
                          <span>{control.label}</span>
                          {control.hint !== undefined && <small>{control.hint}</small>}
                        </label>
                      );
                    }
                    const slider = props.sliders?.[control.id];
                    return (
                      <label
                        key={control.id}
                        style={{
                          ...PROSE,
                          left: row.left,
                          top: row.top,
                          width: Math.max(1, row.width),
                          height: Math.max(1, row.height),
                          pointerEvents,
                          cursor: 'pointer',
                        }}
                      >
                        {control.kind === 'checkbox' ? (
                          <input
                            type="checkbox"
                            data-control={control.id}
                            {...(testId === undefined ? {} : { 'data-testid': testId })}
                            checked={control.checked === true}
                            disabled={control.disabled === true}
                            onChange={(event) => props.onCheckbox?.(control.id, event.target.checked)}
                            onFocus={focus(control.id)}
                            onBlur={blur}
                            style={inner}
                          />
                        ) : (
                          <input
                            type="range"
                            data-control={control.id}
                            {...(testId === undefined ? {} : { 'data-testid': testId })}
                            min={slider?.min ?? 0}
                            max={slider?.max ?? 1}
                            step={slider?.step ?? 0.05}
                            value={slider?.value ?? 0}
                            disabled={control.disabled === true}
                            onChange={(event) => props.onSlider?.(control.id, Number(event.target.value))}
                            onFocus={focus(control.id)}
                            onBlur={blur}
                            /*
                              The handle's drawn position, published on the
                              element the browser positions from.

                              It painted the WebKit track once; the canvas
                              paints the handle now. It is still here because
                              it is the seam `settings-sliders.test.ts`
                              measures — the number printed on the page against
                              the number the handle sits at — and that seam is
                              exactly as worth checking when the handle is
                              drawn as when it was a pseudo-element.
                            */
                            style={{ ...inner, '--sm-fill': `${(control.fraction ?? 0) * 100}%` } as React.CSSProperties}
                          />
                        )}
                        <span>{control.label}</span>
                        {/* `<small>` rather than a span: a hint is fine print,
                            which is what the element means, and it keeps the
                            row's spans to the three `settings-sliders.test.ts`
                            reads — label, mark, sentence. */}
                        {control.hint !== undefined && <small>{control.hint}</small>}
                        {/*
                          Two channels for one number, exactly as the CSS panel
                          carried them: the mark the page prints and the
                          sentence an ear needs. The drawn readout is the
                          spoken form here — see `Settings.tsx` for why "×1.00"
                          could not survive the move — and this span is what
                          `access.spec.ts` reads "100%" out of.
                        */}
                        {control.kind === 'slider' &&
                          (slider?.spoken === undefined || slider.spoken === control.readout ? (
                            <span>{control.readout ?? ''}</span>
                          ) : (
                            <>
                              {/* The mark the page prints, and then the
                                  sentence an ear needs. `Settings.tsx` argues
                                  this at length: "×1.00" read aloud is "times
                                  one point zero zero", which is not how
                                  anybody describes how large their type is. */}
                              <span aria-hidden="true">{control.readout ?? ''}</span>
                              <span>{slider.spoken}</span>
                            </>
                          ))}
                      </label>
                    );
                  })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* The note                                                                   */
/* -------------------------------------------------------------------------- */

export interface PixelNoteProps {
  /** The live region's accessible name, and the scroller's. */
  readonly label: string;
  readonly blocks: readonly PanelBlock[];
  /** What is read out, for whoever is having it read to them. */
  readonly said: string;
  readonly textScale: number;
  readonly highContrast?: boolean;
  readonly frameInset?: number;
  readonly testId?: string;
  /** What it is not to lie over. */
  readonly clearOf: KeepClear;
}

/**
 * A page the world hands you, with no scrim and no focus trap.
 *
 * The survey is not a dialog: it is not modal, it does not take focus, and it
 * goes away with the same key that opened it. What it shares with the four
 * dialogs is everything else — the same paper, the same font, the same buffer,
 * the same cut mark — which is the whole point of there being one kit. It is
 * no bigger than what is on it, since they are still standing in what it is about.
 *
 * It stays a live region. §12's rule is that nothing may be delivered through
 * one channel, and this is the one thing in the product the player explicitly
 * asked for, so it is announced as well as drawn — `assertive`, because
 * interrupting whatever else was being read is correct for something somebody
 * just asked for. What is announced is not what is drawn: an arrow and a number
 * say it to somebody who can see where the arrow points, and to nobody else.
 */
export function PixelNote(props: PixelNoteProps): React.ReactElement {
  const viewport = useViewportSize();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inset = props.frameInset ?? readFrameInset();
  const { view, spec } = useMemo(
    () => notePage(viewport.width, viewport.height, inset, props.blocks, props.textScale, props.clearOf),
    [viewport.width, viewport.height, inset, props.blocks, props.textScale, props.clearOf],
  );

  const scroll = usePageScroll(spec, view.scale, null);
  const { layout } = scroll;

  useLayoutEffect(() => {
    const surface = paint(canvasRef.current, view);
    if (surface === null) return;
    drawPanel(surface, layout, {
      ...(props.highContrast === true ? { screen: null, highContrast: true } : {}),
    });
    // Same argument as the dialog's: this one sits over live gameplay, where
    // the HUD renders on every tick of the ritual.
  }, [view, layout, props.highContrast]);

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 21, pointerEvents: 'none' }}>
      <PanelCanvas ref={canvasRef} view={view} />
      <div
        ref={scroll.ref}
        {...scroll.handlers}
        role="status"
        aria-live="assertive"
        aria-atomic="true"
        aria-label={props.label}
        {...(props.testId === undefined ? {} : { 'data-testid': props.testId })}
        // Focusable because it scrolls, for the same reason the dialog's page
        // is: a talkative campsite has more to say than fits, and a region a
        // mouse can scroll and a keyboard cannot is content nobody can reach.
        tabIndex={0}
        style={{
          ...boxStyle(scrollport(layout), view.scale, PROSE),
          overflowY: 'auto',
          overflowX: 'hidden',
          overscrollBehavior: 'contain',
          scrollbarWidth: 'none',
          pointerEvents: 'auto',
          outline: 'none',
        }}
      >
        <div style={{ height: scrollExtent(layout) * view.scale, overflow: 'hidden' }}>{props.said}</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

/** The one `<canvas>` both panels draw into, sized in whole buffer pixels. */
const PanelCanvas = ({
  ref,
  view,
}: {
  ref: React.RefObject<HTMLCanvasElement | null>;
  view: OverlayView;
}): React.ReactElement => (
  <canvas
    ref={ref}
    aria-hidden
    width={view.width}
    height={view.height}
    style={{
      position: 'absolute',
      left: 0,
      top: 0,
      width: view.width * view.scale,
      height: view.height * view.scale,
      pointerEvents: 'none',
    }}
  />
);
