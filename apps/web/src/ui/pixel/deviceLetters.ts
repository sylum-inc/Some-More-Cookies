/**
 * The device's own type, for the letters this game has not drawn.
 *
 * `bitmapFont.ts` decides which words those are. This is the half of it that
 * needs a browser: how wide the device sets them, and setting them. They go
 * into the same small buffer as everything else and are blown up with it, so
 * their pixels are the panel's pixels; the one liberty is that their edges are
 * shaded, because a kanji ten rows high in one flat colour is a blot.
 *
 * Nothing is read back from a canvas. Some browsers answer that with noise.
 */

import { DEVICE_EM, setDeviceWidth } from '../../render/bitmapFont.js';

export function deviceFont(size: number): string {
  return `${size}px system-ui, sans-serif`;
}

/** Lets the font ask this browser how wide its letters are. Does nothing in Node. */
export function offerDeviceLetters(): void {
  if (typeof document === 'undefined') return;
  const ctx = document.createElement('canvas').getContext('2d');
  if (ctx === null) return;
  const known = new Map<string, number>();
  setDeviceWidth((text, scale) => {
    const key = `${scale}/${text}`;
    let width = known.get(key);
    if (width === undefined) {
      const font = deviceFont(DEVICE_EM * scale);
      if (ctx.font !== font) ctx.font = font;
      width = Math.ceil(ctx.measureText(text).width / scale);
      if (known.size > 20_000) known.clear();
      known.set(key, width);
    }
    return width;
  });
}
