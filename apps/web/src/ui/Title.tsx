/**
 * The title: the name, where this is, and what to do about it.
 *
 * There was a sentence about the way in as well, of up to thirty words, over a
 * picture of it. The name goes when somebody sets off, because from there on
 * the picture is the thing to look at, and the line under it becomes whatever
 * the walk says.
 */

import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { FRAMES, logotype, logotypeFrame } from './pixel/logotype.js';
import { type, typePixel } from './styles.js';

/** Flickers a second. */
const FLICKER = 8;
/** Between our name and what it is under. */
const CLEAR_PX = 10;

/** Every flicker of the name, one under another, for the stylesheet to step down. */
function strip(stacked: boolean): { url: string; width: number; height: number } {
  const logo = logotype(stacked);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [logo.width, logo.height * FRAMES];
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const whole = ctx.createImageData(canvas.width, canvas.height);
    for (let f = 0; f < FRAMES; f += 1) whole.data.set(logotypeFrame(logo, f), f * logo.width * logo.height * 4);
    ctx.putImageData(whole, 0, 0);
  }
  return { url: canvas.toDataURL(), width: logo.width, height: logo.height };
}

export function Title({ line, walking, textScale, highContrast, reducedMotion, width, height }: {
  line: string;
  walking: boolean;
  textScale: number;
  highContrast: boolean;
  reducedMotion: boolean;
  width: number;
  height: number;
}): React.ReactElement {
  const stacked = height > width;
  const logo = useMemo(() => strip(stacked), [stacked]);
  const size = Math.max(1, Math.floor(Math.min((width * (stacked ? 0.8 : 0.58)) / logo.width, (height * 0.3) / logo.height)));
  const name = useRef<HTMLDivElement>(null);
  const [down, setDown] = useState(0);
  // Under what is in the corner, where that is in the way of it: with its name on, on a small telephone, "Settings" was over half of ours.
  useLayoutEffect(() => {
    const pages = document.querySelector('[data-testid="corner-controls"]')?.lastElementChild?.getBoundingClientRect();
    const own = name.current!.getBoundingClientRect();
    const isInTheWay = pages !== undefined && pages.left < own.right && pages.bottom > own.top - down;
    setDown(isInTheWay ? Math.ceil(pages.bottom - own.top + down) + CLEAR_PX : 0);
  }, [width, height, size, down, textScale, highContrast]);

  const dot = typePixel(textScale);
  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 15 }}>
      <div
        ref={name}
        className="sm-logotype"
        data-testid="logotype"
        role="img"
        aria-label="Some More"
        style={{
          position: 'absolute',
          left: `calc(50% - ${(logo.width * size) / 2}px)`,
          top: `calc(${stacked ? '15%' : '13%'} + ${down}px)`,
          width: logo.width * size,
          height: logo.height * size,
          backgroundImage: `url(${logo.url})`,
          backgroundSize: `100% ${FRAMES * 100}%`,
          animation: reducedMotion || walking ? 'none' : `sm-logotype ${FRAMES / FLICKER}s steps(${FRAMES}, jump-none) infinite`,
          opacity: walking ? 0 : 1,
          transition: reducedMotion ? 'none' : 'opacity 700ms steps(5)',
        }}
      />
      <div
        style={{
          ...type(textScale),
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: '9%',
          margin: '0 auto',
          width: `min(78vw, ${FORTY_LETTERS * dot}px)`,
          textAlign: 'center',
          color: '#efe6d2',
          textShadow: `${dot}px 0 0 #0b0806, 0 ${dot}px 0 #0b0806, ${dot}px ${dot}px 0 #0b0806, -${dot}px 0 0 #0b0806, 0 -${dot}px 0 #0b0806`,
        }}
      >
        {/*
          Announced as well as drawn, because nothing here is delivered through
          one channel (§12), and a walk in the dark is exactly the moment a
          player who cannot see the screen has least else to go on.
        */}
        <div aria-live="polite" data-testid="arrival-beat">
          {line}
        </div>
        <div className={walking ? undefined : 'sm-breath'} style={{ marginTop: 9 * dot, color: walking ? '#a89878' : '#ffc061' }}>
          {walking ? 'Tap to go straight in' : 'Tap to walk in'}
        </div>
      </div>
    </div>
  );
}

/** Pixels of the face to a comfortable line. */
const FORTY_LETTERS = 224;
