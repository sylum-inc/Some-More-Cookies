/**
 * Shared UI tokens.
 *
 * The interface is a field journal and a campground booklet, not a dashboard
 * (spec §6.2). Warm paper, stamped ink, monospaced machine text.
 *
 * ## What is left in here, and what is not
 *
 * The overlays are not. All five are drawn into the pixel buffer now, in the
 * eleven colours of `ui/pixel/palette.ts` and the 5x9 face of
 * `render/bitmapFont.ts`, and the four hundred lines of panel material that
 * used to live at the bottom of `GLOBAL_CSS` went with the last of them. The
 * note where they used to be says where each rule ended up.
 *
 * What remains is what is genuinely still CSS: the tokens themselves (which
 * `pixel/palette.ts` copies, exactly, and a test holds it to), the HUD's dark
 * plates, its grid of named areas, the focus outline and the reduced-motion
 * rule. `TOKENS` is the one thing in this file both worlds share, and that is
 * the point of it.
 */

// No React hook lives here any more — `useScrollCut` was the last one and the
// layout answers its question by construction. The import stays for the
// `React.CSSProperties` the style helpers below are typed as.
import type React from 'react';

import { FACE_EM, PIXEL_FAMILY } from '../render/pixelFace.js';

export const TOKENS = {
  paper: '#e8e0cd',
  paperEdge: '#d6cbb1',
  ink: '#2a2620',
  inkSoft: '#5c554a',
  stamp: '#8f3b2a',
  night: '#0a0d12',
  amber: '#ffa42c',
  ice: '#8fd4ff',
  ember: '#ff6a1f',
} as const;

/**
 * The game's own type, and only behind it whatever the machine has.
 *
 * There were four stacks here, a hand, a serif, a typewriter and a sans, and
 * between them everything the interface said was in somebody else's letters.
 */
export const TYPEFACE = `"${PIXEL_FAMILY}", "Courier New", ui-monospace, monospace`;

/**
 * How many CSS pixels across one pixel of the type is.
 *
 * Always a whole number of the screen's own, or every stem is smeared over two
 * of them. One and three fifths is what the player's setting multiplies: that
 * comes to two on a desk and one and a half on most telephones.
 */
export function typePixel(textScale = 1): number {
  const dense = (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1;
  return Math.max(1, Math.round(1.6 * textScale * dense)) / dense;
}

/** Type at the player's size, with three rows between one line and the next. */
export function type(textScale = 1): React.CSSProperties {
  return {
    fontFamily: TYPEFACE,
    fontSize: `${FACE_EM * typePixel(textScale)}px`,
    fontWeight: 400,
    lineHeight: 1.2,
    letterSpacing: 0,
  };
}

/**
 * Whole pixels, everywhere, always.
 *
 * Every size in this interface is a base number times the player's text scale,
 * and text scale runs 0.85 to 1.8 in steps of 0.05 — so almost every one of
 * them was landing on a fraction. `12.5 * 1.15` is 14.375px, which the browser
 * renders by antialiasing the stems of the type across two device pixels, and
 * an art grade of the build called the result "fully antialiased modern web
 * typography" sitting next to a nearest-neighbour 320x240 world. It was right:
 * the world cannot draw a half-pixel and neither should the panels over it.
 *
 * Rounding at the point of use rather than trusting authors to pick sizes that
 * happen to divide, because the multiplier is the player's and there is no set
 * of base numbers that stays whole across all twenty of its stops.
 */
export function px(n: number, scale = 1): string {
  return `${Math.round(n * scale)}px`;
}

/** The smaller side of a page on which the room round a thing is what it was drawn with. */
const A_PAGE_PX = 400;

/**
 * How much of that room there is: as much more as the letters are larger, where
 * there is page for it. On a telephone it is the letters that grow and nothing
 * else, or there is no room left for the words they are in.
 */
export function roomFor(textScale = 1): number {
  const side = typeof innerWidth === 'number' && typeof innerHeight === 'number' ? Math.min(innerWidth, innerHeight) : Infinity;
  return Math.min(textScale, Math.max(0.75, side / A_PAGE_PX));
}

/** Whether a page is so low that what is over the radio, or has its name on it, has to do with one row. */
export const isLow = (): boolean => typeof innerHeight === 'number' && innerHeight < 600;

/**
 * Whether a page is so small for letters of that size that what is said goes
 * across the top of it, and everything else there is of it is left to what there
 * is to press. That is more with the names on. See `.sm-hud-cramped`.
 */
export const isCramped = (textScale = 1, hasNames = false): boolean => typeof innerHeight === 'number' && innerHeight < (innerHeight <= innerWidth ? 210 : hasNames ? 480 : 420) * textScale;

/**
 * What the heads-up display is made of.
 *
 * §6.2 has always said field journal and campground booklet — warm paper,
 * stamped ink, monospaced machine text — and the HUD had been ignoring it: 11
 * to 13 pixels of system sans in slate-grey rounded rectangles, which is what
 * a browser looks like and not what this looks like. Every channel drew its
 * own box, so the boxes also disagreed with each other about width, colour and
 * corner radius, and two of them stacked at different offsets.
 *
 * One plate, therefore, and everything sits on it. Three surfaces:
 *
 *   PLATE   what the world says. A dark, warm, deeply recessed card with a
 *           stamped amber rule down its leading edge — the rule is the whole
 *           identity, and it is the one place the HUD is allowed a saturated
 *           colour.
 *   PANEL   what your thumb can do. The same card, bevelled *out* instead of
 *           in, because a thing you press must look like it stands up.
 *   MACHINE small monospaced capitals for anything the SM-01 or the sky is
 *           reporting, which is the "machine text" half of §6.2.
 *
 * Dark rather than the cream paper the overlays use, deliberately. Paper is
 * right for a booklet you have stopped to read; a cream card floating over a
 * night forest is a hole punched in the picture, and the D7 legibility floor
 * cuts both ways — a HUD that outshines the fire is as wrong as one that
 * disappears into it.
 */
export const SURFACE = {
  /** The card itself: warm-black, not the blue-grey it used to be. */
  plate: 'linear-gradient(180deg, rgba(26,22,18,0.90), rgba(14,12,10,0.94))',
  plateHigh: 'rgba(6,5,4,0.96)',
  /**
   * The lit edge along the top, and the shadow the card sits in.
   *
   * Two pixels, not one. A 1px inset highlight over a 320x240 world upscaled
   * by four is a quarter of a world pixel: at every scale factor the browser
   * resolves it by fading it, so the bevel that was supposed to say "this
   * stands up" arrived as a grey blur along one edge. Two pixels survives the
   * rounding and reads as the moulded plastic it is imitating.
   */
  bevelOut:
    'inset 2px 2px 0 rgba(214,203,177,0.22), inset -2px -2px 0 rgba(0,0,0,0.62), 0 2px 5px rgba(0,0,0,0.55)',
  bevelIn:
    'inset 2px 2px 0 rgba(0,0,0,0.62), inset -2px -2px 0 rgba(214,203,177,0.14), 0 2px 4px rgba(0,0,0,0.5)',
  /** The stamped rule. Three pixels, on the leading edge, always. */
  rule: `3px solid ${TOKENS.amber}`,
  ruleQuiet: `3px solid ${TOKENS.stamp}`,
  /** Ink on this surface, as paper would be under a lamp. */
  ink: 'rgba(232,224,205,0.94)',
  inkSoft: 'rgba(232,224,205,0.66)',
} as const;

/**
 * The prose plate: the one thing on screen that should look like a book.
 *
 * Square corners on purpose. A rounded rectangle is the single most reliable
 * tell that something was styled by a web framework rather than drawn, and
 * this game is imitating hardware that could not draw one.
 */
export function plate(textScale: number, high = false): React.CSSProperties {
  return {
    background: high ? SURFACE.plateHigh : SURFACE.plate,
    color: SURFACE.ink,
    borderLeft: high ? SURFACE.rule : SURFACE.ruleQuiet,
    borderRadius: 0,
    boxShadow: SURFACE.bevelIn,
    padding: `${px(7, roomFor(textScale))} ${px(12, roomFor(textScale))}`,
    ...type(textScale),
    textAlign: 'left',
  };
}

/*
 * `paperPanel`, `paperPadding` and `CUT_MARK_PX` were here.
 *
 * They were the CSS panel's stock — a halftone over a warm gradient, a hard
 * ink border, and a fixed allowance at the bottom of a scroll region for the
 * mark that says a page continues. Every one of them is now drawn:
 * `ui/pixel/chrome.ts` mitres the border and `drawPaperPanel` screens the
 * paper, `ui/pixel/dither.ts` puts the halftone on it, and the allowance is
 * `PanelMetrics.cutMark`, which is reserved by `layoutPanel` rather than
 * remembered by each caller. The arguments they carried went with them into
 * those files; nothing was thrown away except the declarations.
 */

/**
 * Off screen, but read aloud.
 *
 * The `clip`/`clip-path` pair rather than `display: none` or `visibility:
 * hidden`, either of which takes the element out of the accessibility tree as
 * well as out of the picture, which is the opposite of what this is for.
 */
export const SR_ONLY: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
  border: 0,
};

/** Spaced capitals, for what a machine or the sky is reporting. */
export function machineText(textScale: number): React.CSSProperties {
  return {
    ...type(textScale),
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: SURFACE.inkSoft,
  };
}

/*
 * `useScrollCut` was here.
 *
 * It measured a DOM scroller and told `.sm-panel-tall` whether to draw its
 * mark. `layoutPanel` answers the same question by construction now — it knows
 * where the flow ends and where the viewport does, so `PanelLayout.cut` is
 * null when there is nothing below and a rectangle when there is, and there is
 * no scrollHeight to measure or ResizeObserver to keep alive. The lesson it
 * was written for survives in `pixel/panel.ts`: a mark on a page with nothing
 * below it is the same lie as no mark on a page that has more.
 */

/** Injects the global stylesheet. */
export const GLOBAL_CSS = `
  * { box-sizing: border-box; }
  html, body, #root { height: 100%; margin: 0; padding: 0; background: ${TOKENS.night}; overflow: hidden; }
  body { font: 20px/1.2 ${TYPEFACE}; font-synthesis: none; color: ${TOKENS.paper}; -webkit-font-smoothing: antialiased; overscroll-behavior: none; }
  /* The low internal resolution is upscaled with nearest, which is the whole
     point of ADR-0003 — never let the browser smooth it. */
  canvas { image-rendering: pixelated; image-rendering: crisp-edges; touch-action: none; display: block; }
  button { font: inherit; color: inherit; cursor: pointer; }
  /*
    The overlays used to be here, and they are drawn now.

    .sm-overlay, .sm-panel, .sm-panel-tall, .sm-panel-scroll and its scrollbar,
    the cut mark keyed on data-more, the repainted input[type="range"]
    .sm-slider, .sm-stamp and .sm-close were about four hundred lines of this
    sheet, and the last of the five panels that used them moved into the pixel
    buffer with this change (spec section 6.2). Every one of them exists, in
    the game's own eleven colours and its own font, in ui/pixel/ — the halftone
    in dither.ts, the mitred bevel and the stamp and the slider in chrome.ts,
    the cut in panel.ts, the scrim over the world in dither.ts — and the
    reasoning each rule carried moved with it rather than being deleted. Read
    those files: none of this is lost, and none of it is CSS any more.

    (No backticks in this comment, and that is not fussiness. This whole string
    is a template literal, so one backtick in a note about a selector ends the
    stylesheet in the middle of a sentence and the rest of the file becomes
    something the parser has to guess at.)

    Two things about them were structural rather than decorative and are worth
    saying once more here, because they are the reasons the panels kept
    failing:

      1. NOTHING SHIPPED IS A FADE THAT MATCHES ITS OWN BACKGROUND. The mark at
         a cut is a *dither*, which is legible at any two colours because a
         reader sees the pattern rather than the value. A gradient ending on
         the colour the paper already was shipped three times and could not be
         seen in any of them.
      2. THE BEZEL IS PUBLISHED, NOT GUESSED. --sm-frame-inset is still written
         on the root element by ui/Frame.tsx and is still what an overlay
         insets itself by: PixelPanel takes it as a prop and falls back to
         reading that property. Two numbers that agree by luck at one window
         size is not a layout.
  */
  /*
    The bottom of the frame, in the two shapes a screen comes in.

    Hud.tsx's doctrine is one column down the left for what the world says and
    one up the right for what your thumb can do, and on a phone the markup was
    not honouring it: the left column and the right column were *stacked*, so
    the bottom of the screen was as tall as the sum of the two. In landscape
    on a 393-line viewport that sum is taller than the viewport, and the words
    rode up over the status chips in the top-left corner — visible in
    artifacts/gallery/phone-landscape.png, and not caught by the mobile suite
    because it only checks channel collisions in portrait. In portrait the
    same stack parked two plates of prose directly over the fire, which is the
    subject of the game.

    So this is a grid with named areas and one query, rather than a stack with
    exceptions in it. The query is on the aspect of the window, not on a device
    width, because the thing that decides which arrangement works is whether
    there is more room across or down:

      TALL   the words dock to the bottom edge, in one full-width band, and
             everything you can press is over them: the pad under one thumb
             and the acts under the other, or over it where they are too wide
             to be beside it. This is the shape a dialogue box has had since
             1989 and it is the shape that leaves the middle of the picture
             alone.
      WIDE   the words and the acts share one row, so the bottom of the screen
             is as tall as the taller of them rather than as tall as both, and
             the pad sits under the words on the left where a thumb is.

    The whole grid is then capped short of what is in the top corners, by being
    in what they leave, so theirs is reserved rather than merely usually free.
  */
  .sm-hud-rest {
    position: relative;
    flex: 1 1 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    pointer-events: none;
  }
  .sm-hud-bottom {
    display: grid;
    align-content: end;
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-areas: "thumbs" "words";
    /* No further up than the corners come down. */
    max-height: 100%;
    overflow: hidden;
  }
  /*
    What is said is there to the last letter. Where there is no room left for it
    it lies over the pad for as long as it is up, which is next to it in either
    shape and works just as well from under there. It was cut off at the top
    instead, and whoever needed the largest letters on a small telephone had a
    dark strip to read.
  */
  .sm-hud-words { grid-area: words; align-self: end; z-index: 1; }
  /* Upright the buttons are over it, and this is the room that is kept for the longest line of it. */
  .sm-hud-longest { visibility: hidden; }
  /* Upwards, so that it is the pad that stays at the bottom if they are one over the other. */
  .sm-hud-thumbs { grid-area: thumbs; display: flex; flex-wrap: wrap-reverse; align-items: flex-start; }
  .sm-hud-stick { grid-area: stick; }
  /* Over the picture and out of everybody's way: there is no telling that it
     is there until somebody has tabbed to it, and it used to take the room for
     itself, and every press on the s'more as well. */
  .sm-hud-bite { position: absolute; top: 0; left: 50%; transform: translateX(-50%); pointer-events: none; }
  .sm-hud-bite:focus-within { z-index: 1; }
  @media (max-width: 500px) { .sm-hud-bite { left: 12px; transform: none; } }
  .sm-hud-acts { grid-area: acts; margin-left: auto; display: flex; flex-direction: column; align-items: flex-end; justify-content: flex-end; }
  .sm-hud-small { display: contents; }
  .sm-hud-row { display: flex; flex-wrap: wrap; justify-content: flex-end; }
  /* Two to a row on a telephone held upright, and the camera is one of them. A
     third in a row was in the middle of the picture, which is where whatever
     they have just bent down to is: the moth that said it could be touched was
     under the button for touching it. */
  @media (max-aspect-ratio: 1/1) {
    .sm-hud-pairs { display: flex; flex-wrap: wrap; justify-content: flex-end; max-width: max(36vw, calc(2 * var(--sm-button) + 16px)); }
    .sm-hud-pairs > .sm-hud-row:not([data-testid]) { display: contents; }
  }
  /* And one, with their names on. Two of those leave no room for the pad beside them, and went up over it, to where the s'more is. */
  @media (max-aspect-ratio: 1/1) and (max-width: 500px) { .sm-hud-named .sm-hud-row { flex-direction: column; align-items: flex-end; } }
  /* The two that there are with a hand on the radio, where there is not much left over that. */
  @media (min-aspect-ratio: 1/1), (max-height: 599px) { .sm-hud-docked .sm-hud-acts { flex-flow: row wrap; } }
  @media (min-aspect-ratio: 1/1) {
    /* What the acts are taller by is over the words, and not shared out with a pad that may not be there. */
    .sm-hud-bottom {
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-rows: minmax(0, 1fr) auto;
      grid-template-areas: "words acts" "stick acts";
    }
    .sm-hud-thumbs { display: contents; }
    /* From the top down where it is too long, and not up over the corners. */
    .sm-hud-words { align-self: safe end; }
    /* With their names on they are one over another, and leave half of it to what is said. */
    .sm-hud-named .sm-hud-acts { max-width: 50vw; }
    /* No further in from the side than a book that is open in front of them,
       and no more buttons than there is to the other side of it. */
    .sm-reading { --sm-words: max(24vw, var(--sm-clear, 0px)); }
    .sm-named .sm-hud-acts { max-width: calc(120px + 11ch); }
  }
  /* And upright that is at the foot of the picture, so what is said goes up into the sky, and what a thumb can do to the bottom.
     So it does for whatever else they have their nose to: between the two there is most of the picture left for it. */
  @media (max-aspect-ratio: 1/1) {
    .sm-nose {
      height: 100%;
      grid-template-rows: minmax(0, 1fr) auto;
      grid-template-areas: "words" "thumbs";
    }
    .sm-nose .sm-hud-words { align-self: start; }
    /* Or at the top of it, where there is no room for it any lower: then beside what a thumb can do, as it is in a wide one. */
    .sm-nose.sm-overhead {
      height: auto;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas: "words acts" "stick acts";
    }
    .sm-overhead .sm-hud-thumbs { display: contents; }
    .sm-nose.sm-overhead .sm-hud-words { align-self: end; }
  }
  /*
    And across the top of it, whatever they are doing, where the page is small
    for the letters. At the foot of an upright one the words had all there is,
    and the buttons stood in the middle of the picture, over the s'more; and next
    to the buttons of a wide one there was room for eight letters to a row. Under
    the corners for as long as there is room for it, and up over them where there
    is none: what is in there is pressed once in an evening, and a line is gone
    again in seconds. All the rest of the page is for what there is to press.
  */
  .sm-hud-bottom.sm-hud-cramped {
    --sm-words: 100%;
    height: 100%;
    overflow: visible;
    grid-template-rows: minmax(0, 1fr) auto;
  }
  /* What is under it takes up whatever is left, and where nothing is left it goes up and not down. */
  .sm-hud-bottom.sm-hud-cramped .sm-hud-words { align-self: stretch; min-height: 0; }
  .sm-hud-cramped .sm-hud-words::after { content: ''; flex: 1 1 0; }
  .sm-hud-cramped .sm-hud-small { display: flex; flex-wrap: wrap; justify-content: flex-end; }
  .sm-hud-cramped .sm-hud-small > .sm-hud-row:not([data-testid]) { display: contents; }
  @media (max-aspect-ratio: 1/1) {
    .sm-hud-bottom.sm-hud-cramped { grid-template-columns: minmax(0, 1fr); grid-template-areas: "words" "thumbs"; }
    .sm-hud-cramped .sm-hud-thumbs { display: flex; }
  }
  @media (min-aspect-ratio: 1/1) {
    .sm-hud-bottom.sm-hud-cramped { grid-template-columns: auto minmax(0, 1fr); grid-template-areas: "words words" "stick acts"; }
    .sm-hud-cramped.sm-hud-named .sm-hud-acts { max-width: none; }
  }
  /*
    The HUD sits under the picture's light. See \`ui/hudKey.ts\`.

    Dimmed by default to a ceiling below the fire, and brought to full
    brightness only while the player is actually using it: a control with
    keyboard focus, or one being pressed. "Recessive by default, brightening
    only on touch" is how an art director on the panel described it, and it is
    also the right answer for a keyboard player, who should never have to find
    a focused control in a dimmed panel.

    \`:focus-visible\` rather than \`:focus-within\`, and that is the whole
    difference: a mouse click focuses a button too, and focus stays on it after
    the overlay it opened is closed, so \`:focus-within\` would leave the HUD at
    full brightness for the rest of the session after one click. Chrome only
    matches \`:focus-visible\` for keyboard focus.
  */
  .sm-hud-chrome { filter: brightness(var(--hud-key, 1)); }
  .sm-hud-chrome:has(:focus-visible), .sm-hud-chrome:has(:active) { filter: none; }
  .sm-focus:focus-visible { outline: 3px solid ${TOKENS.amber}; outline-offset: 2px; }
  /*
    A key as a key, and what a finger does as that. What each of them is for is
    a word or two behind it, and the pairs break between and not inside.
  */
  .sm-sign { display: inline-block; margin-right: 1em; }
  .sm-sign:last-child { margin-right: 0; }
  .sm-key, .sm-hand { font: inherit; display: inline-block; margin-right: 0.15em; color: ${TOKENS.paper}; }
  .sm-key { padding: 0 0.3em; background: rgba(214,203,177,0.2); box-shadow: inset 1px 1px 0 rgba(232,224,205,0.4), inset -1px -2px 0 rgba(0,0,0,0.6); }
  .sm-hand { color: #dcae6c; }
  /*
    There is another line, and the same press will say it. Three rows of square
    pixels, nodding a pixel at a time, which is how a handheld's text box has
    always said so.
  */
  .sm-more {
    display: inline-block; width: 0.5em; height: 0.3em; margin-left: 0.4em; vertical-align: 0.1em;
    background:
      linear-gradient(${TOKENS.amber}, ${TOKENS.amber}) 0 0 / 0.5em 0.1em no-repeat,
      linear-gradient(${TOKENS.amber}, ${TOKENS.amber}) 0.1em 0.1em / 0.3em 0.1em no-repeat,
      linear-gradient(${TOKENS.amber}, ${TOKENS.amber}) 0.2em 0.2em / 0.1em 0.1em no-repeat;
    animation: sm-more 1s steps(1) infinite;
  }
  @keyframes sm-more { 50% { transform: translateY(0.1em); } }
  /* The one slider that is not drawn on a page. Square, like everything it is screwed to. */
  .sm-range { -webkit-appearance: none; appearance: none; width: 6em; height: 1.2em; background: transparent; }
  .sm-range::-webkit-slider-runnable-track { height: 6px; background: #0b0c10; box-shadow: 0 2px 0 rgba(214,203,177,0.22); }
  .sm-range::-moz-range-track { height: 6px; background: #0b0c10; box-shadow: 0 2px 0 rgba(214,203,177,0.22); }
  .sm-range::-webkit-slider-thumb { -webkit-appearance: none; width: 10px; height: 18px; margin-top: -6px; background: ${TOKENS.paperEdge}; box-shadow: inset -2px -2px 0 rgba(0,0,0,0.4); }
  .sm-range::-moz-range-thumb { width: 10px; height: 18px; border: 0; border-radius: 0; background: ${TOKENS.paperEdge}; box-shadow: inset -2px -2px 0 rgba(0,0,0,0.4); }
  /* The name, a flicker at a time down a strip of them. See ui/Title.tsx. */
  .sm-logotype { image-rendering: pixelated; background-repeat: no-repeat; }
  @keyframes sm-logotype { to { background-position-y: 100%; } }
  /* What to press, on the title: down a shade and up again, never gone. */
  .sm-breath { animation: sm-breath 1.8s steps(1) infinite; }
  @keyframes sm-breath { 0%, 50% { opacity: 1; } 25%, 75% { opacity: 0.8; } 62% { opacity: 0.6; } }
  @media (prefers-reduced-motion: reduce) { * { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }
`;
