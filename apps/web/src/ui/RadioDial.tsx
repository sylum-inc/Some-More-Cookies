/**
 * A hand on the camp radio.
 *
 * The set's own face along the bottom of the picture, with the campsite as it
 * was above it. The scale goes where it is pressed, the big knob goes slowly,
 * the small one is how loud, and there is a key for each band and one for off.
 * What is coming in is heard, and seen, and said in the one line there is for
 * what is heard; there is no list of stations, because a radio does not have
 * one, and nothing here says how any of it is worked.
 *
 * It used to be a page. It dimmed the whole campsite, it had a sentence, a
 * station's name that took four rows of a telephone, and seven buttons with
 * words on them, and whatever somebody was told meanwhile was underneath it. And
 * two of the three bands could not be tuned at all, because it reckoned the
 * width of a band once and the rules reckoned it again: see `turnDial`.
 *
 * It is not in anybody's way. Whoever drags the world about is looking round with
 * a hand on the radio. A tap on the world is somewhere else to be, and leaves
 * it, and so does any key that is not one of its own.
 */

import { useEffect, useLayoutEffect, useMemo, useReducer, useRef } from 'react';
import {
  availableBands,
  describeReception,
  dialAt,
  hashString,
  placeOnDial,
  setRadioBand,
  setRadioDial,
  setRadioVolume,
  smoothstep,
  toggleRadio,
  turnRadioDial,
  type RadioState,
  type RitualState,
} from '@somemore/sim';
import { nowOf } from '../render/radioDial.js';
import { PANEL_PALETTE, type PanelInk } from './pixel/palette.js';
import type { PanelSurface, Rect } from './pixel/surface.js';
import { MARGIN, asDrawn, drawCase, drawNow, fitSet, type Knob, type SetKey } from './radioFace.js';
import { useDialog } from './useDialog.js';

export interface RadioDialProps {
  ritual: RitualState;
  /** What there is of the page, inside its frame, in CSS pixels. */
  width: number;
  height: number;
  textScale: number;
  highContrast: boolean;
  /** Whether it is the end of a finger that has to find the keys. */
  byFinger: boolean;
  /** Whether it was come to with keys, so that it shows which of its own has them. */
  byKeys: boolean;
  campsiteSeed: string;
  /** For a knob that has gone past a mark. */
  onNotch?: () => void;
  onChange: () => void;
}

/** In half-widths of a station, which is what the dial is turned by. */
const STEP = { arrow: 1.5, fine: 0.3, page: 15 } as const;
/** How far from a station a press on the scale may be and still have been meant for it, in dots. */
const MEANT = { mouse: 2, touch: 5 } as const;
const NOTCH = 0.05;

/** The keys it has for itself while it is up. Any other is the campsite's. */
const ITS_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', 'Enter', ' ', '+', '=', '-'];
export const isForTheSet = (key: string): boolean => ITS_KEYS.includes(key) || key.length > 1;

/** A knob under a thumb: a hair's breadth at a time when it is turned slowly, and a good deal more in a hurry. */
export function geared(px: number, ms: number): number {
  return px * (0.2 + 1.3 * smoothstep(0.15, 1.5, Math.abs(px) / Math.max(ms, 4)));
}

/** Where a press on the scale was meant for: whoever is a dot or two away, and there if there is nobody. */
export function meantFor(radio: RadioState, place: number, within: number): number {
  const plan = radio.bands[radio.band];
  const near = radio.profile.stations
    .filter(({ band }) => band === radio.band)
    .map(({ dial }) => ({ dial, off: placeOnDial(plan, dial) - place }))
    .filter(({ off }) => Math.abs(off) <= within)
    .sort((a, b) => Math.abs(a.off) - Math.abs(b.off))[0];
  // To the near side of it. The set does the rest: see `HOLDS_ON`.
  return near === undefined ? dialAt(plan, place) : near.dial - Math.sign(near.off) * plan.halfWidth;
}

/** What somebody hears who is having the page read to them. */
export function saidOfDial(radio: RadioState): string {
  const at = radio.dial + radio.drift;
  const where = radio.band === 'fm' ? `${at.toFixed(1)} megahertz` : radio.band === 'am' ? `${Math.round(at)} kilohertz` : `${(at / 1000).toFixed(2)} megahertz`;
  if (!radio.on) return `${where}, off`;
  return `${where}, ${radio.reception.betweenStations ? 'between stations' : describeReception(radio)}`;
}

const SPOKEN: Readonly<Record<SetKey, string>> = { off: 'Off', fm: 'FM', am: 'AM', shortwave: 'Shortwave' };

export function RadioDial({ ritual, width, height, textScale, highContrast, byFinger, byKeys, campsiteSeed, onNotch, onChange }: RadioDialProps): React.ReactElement {
  const { radio } = ritual;
  // Where the focus goes and where it comes back to. It is not a page, so nobody is kept in it.
  const { ref } = useDialog(!byKeys).props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const bands = useMemo(() => availableBands(radio.profile), [radio.profile]);
  const { px, at } = useMemo(() => fitSet(width, height, textScale, byFinger, bands, highContrast), [width, height, textScale, byFinger, bands, highContrast]);

  /* ------------------------------------------------------------- the picture */

  const [, again] = useReducer((n: number) => n + 1, 0);
  const said = useRef('');
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return undefined;
    const image = ctx.createImageData(at.width, at.height);
    const dots = surfaceOf(image);
    drawCase(dots, at, hashString(`radio:${campsiteSeed}`));
    let drawn = '';
    let next = 0;
    const draw = (): void => {
      next = requestAnimationFrame(draw);
      const now = nowOf(radio);
      const key = asDrawn(now, at);
      if (key !== drawn) {
        drawn = key;
        drawNow(dots, at, now);
        ctx.putImageData(image, 0, 0);
      }
      const words = `${saidOfDial(radio)}/${radio.on}/${radio.band}/${Math.round(radio.volume * 100)}`;
      if (words !== said.current) {
        said.current = words;
        again();
      }
    };
    draw();
    return () => cancelAnimationFrame(next);
  }, [at, radio, campsiteSeed]);

  /* --------------------------------------------------------------- the hands */

  const press = (key: SetKey): void => {
    if (key === 'off') toggleRadio(ritual, false);
    else {
      toggleRadio(ritual, true);
      if (radio.band !== key) setRadioBand(ritual, key);
    }
    onChange();
  };
  const louder = (by: number): void => {
    const before = Math.round(radio.volume / NOTCH);
    setRadioVolume(ritual, radio.volume + by);
    if (Math.round(radio.volume / NOTCH) !== before) onNotch?.();
  };

  /** Whichever finger has hold of one of them, and where it was. */
  const held = useRef<{ by: number; x: number; y: number; at: number } | null>(null);
  const take = (event: React.PointerEvent): void => {
    if (held.current !== null) return;
    held.current = { by: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const letGo = (event: React.PointerEvent): boolean => {
    if (held.current?.by !== event.pointerId) return false;
    held.current = null;
    return true;
  };
  /** How far round since the last time: to the right and up is on, as it is on any of them. */
  const turned = (event: React.PointerEvent): { px: number; ms: number } | null => {
    const was = held.current;
    if (was?.by !== event.pointerId) return null;
    held.current = { by: was.by, x: event.clientX, y: event.clientY, at: event.timeStamp };
    return { px: event.clientX - was.x - (event.clientY - was.y), ms: event.timeStamp - was.at };
  };
  const placeOf = (event: React.PointerEvent): number => {
    const glass = event.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - glass.left) / glass.width));
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const on = event.target instanceof Element ? event.target : null;
      const plan = radio.bands[radio.band];
      const isVolume = on?.closest('[data-knob="volume"]') != null;
      const step = event.shiftKey ? STEP.fine : STEP.arrow;
      const ways: Record<string, number> = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step, PageDown: -STEP.page, PageUp: STEP.page };
      const by = ways[event.key];
      if (event.key === '+' || event.key === '=') louder(NOTCH);
      else if (event.key === '-') louder(-NOTCH);
      else if (by !== undefined) {
        if (isVolume) louder(Math.sign(by) * NOTCH * (Math.abs(by) === STEP.page ? 4 : 1));
        else turnRadioDial(ritual, by);
      } else if (event.key === 'Home' || event.key === 'End') {
        const end = event.key === 'End';
        if (isVolume) louder(end ? 1 : -1);
        else setRadioDial(ritual, end ? plan.max : plan.min);
      } else if (event.key === 'Enter' || event.key === ' ') {
        // One of its keys that somebody has got to has this for itself.
        if (on?.closest('button') != null) return;
        press(radio.on ? 'off' : radio.band);
      } else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const box = ({ x, y, width: w, height: h }: Rect): React.CSSProperties => ({ position: 'absolute', left: x * px, top: y * px, width: w * px, height: h * px });
  const round = ({ x, y, r }: Knob): Rect => ({ x: x - r - 3, y: y - r - 3, width: 2 * r + 7, height: 2 * r + 7 });
  const bare: React.CSSProperties = { padding: 0, margin: 0, border: 0, background: 'none', borderRadius: 0, touchAction: 'none' };
  const pressed: SetKey = radio.on ? radio.band : 'off';
  const place = placeOnDial(radio.bands[radio.band], radio.dial + radio.drift);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Camp radio"
      data-testid="radio"
      // A finger that only just missed it did not mean to leave.
      style={{ padding: MARGIN, pointerEvents: 'auto', touchAction: 'none', outline: 'none' }}
      onWheel={(event) => turnRadioDial(ritual, (event.deltaX - event.deltaY) / 70)}
    >
      <div style={{ position: 'relative', width: at.width * px, height: at.height * px }}>
        <canvas
          ref={canvas}
          width={at.width}
          height={at.height}
          aria-hidden="true"
          style={{ display: 'block', width: '100%', height: '100%', imageRendering: 'pixelated' }}
        />
        <div
          className="sm-focus"
          role="slider"
          tabIndex={0}
          aria-label="Tuning"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(place * 100)}
          aria-valuetext={saidOfDial(radio)}
          data-testid="radio-scale"
          style={{ ...bare, ...box(at.glass), cursor: 'pointer' }}
          onPointerDown={(event) => {
            take(event);
            if (held.current?.by === event.pointerId) setRadioDial(ritual, dialAt(radio.bands[radio.band], placeOf(event)));
          }}
          onPointerMove={(event) => {
            if (held.current?.by === event.pointerId) setRadioDial(ritual, dialAt(radio.bands[radio.band], placeOf(event)));
          }}
          onPointerUp={(event) => {
            if (letGo(event)) setRadioDial(ritual, meantFor(radio, placeOf(event), (event.pointerType === 'mouse' ? MEANT.mouse : MEANT.touch) / at.glass.width));
          }}
          onPointerCancel={letGo}
        />
        <div
          data-knob="tuning"
          data-testid="radio-tuning"
          aria-hidden="true"
          style={{ ...bare, ...box(round(at.tuning)), cursor: 'grab' }}
          onPointerDown={take}
          onPointerMove={(event) => {
            const by = turned(event);
            if (by !== null) turnRadioDial(ritual, geared(by.px, by.ms));
          }}
          onPointerUp={letGo}
          onPointerCancel={letGo}
        />
        <div
          className="sm-focus"
          data-knob="volume"
          data-testid="radio-volume"
          role="slider"
          tabIndex={0}
          aria-label="Radio volume"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(radio.volume * 100)}
          style={{ ...bare, ...box(round(at.volume)), cursor: 'grab' }}
          onPointerDown={take}
          onPointerMove={(event) => {
            const by = turned(event);
            if (by !== null) louder(by.px / 140);
          }}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onWheel={(event) => {
            event.stopPropagation();
            louder((event.deltaX - event.deltaY) / 2000);
          }}
        />
        {at.keys.map(({ of, at: where }) => (
          <button
            key={of}
            type="button"
            className="sm-focus"
            aria-label={SPOKEN[of]}
            aria-pressed={of === pressed}
            data-testid={`radio-${of}`}
            style={{ ...bare, ...box(where), cursor: 'pointer' }}
            onClick={() => press(of)}
          />
        ))}
      </div>
    </div>
  );
}

/** A picture of so many dots, written to as one. A rectangle a dot on the page's own canvas was six thousand of them for every step of the needle. */
function surfaceOf({ width, height, data }: ImageData): PanelSurface {
  const dots = new Uint32Array(data.buffer);
  return {
    width,
    height,
    fill(x, y, wide, high, ink) {
      const [x0, y0, x1, y1] = [Math.max(0, Math.round(x)), Math.max(0, Math.round(y)), Math.min(width, Math.round(x + wide)), Math.min(height, Math.round(y + high))];
      for (let row = y0; row < y1; row++) dots.fill(INKS[ink], row * width + x0, row * width + Math.max(x0, x1));
    },
  };
}

/** Each of the inks as it is in memory: blue, green and red from the top of it down, and all of it there. */
const INKS = Object.fromEntries(
  Object.entries(PANEL_PALETTE).map(([ink, hex]) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
    return [ink, ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0];
  }),
) as Record<PanelInk, number>;
