import type { Page } from '@playwright/test';

/**
 * An ear at the page's loudspeakers.
 *
 * Everything else here asks the rules whether something can be heard. The rules
 * can be right about that while nothing comes out: what the page hands over to the
 * sound is a list, and what is not on the list is heard nowhere. So this takes
 * down what is played, as it is played.
 */
export interface Heard {
  /** Both sides together. */
  readonly air: Float32Array;
  readonly rate: number;
}

declare global {
  interface Window {
    __ear?: { readonly context: BaseAudioContext; kept: Float32Array[] | null; ready: boolean };
  }
}

/** Before the page is opened. What comes back takes down that many seconds of it, from now on. */
export async function putAnEarTo(page: Page): Promise<(seconds: number, meanwhile?: () => Promise<unknown>) => Promise<Heard>> {
  await page.addInitScript(() => {
    const join = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode | AudioParam, ...rest: number[]) => AudioNode;
    const hears = `registerProcessor('ear', class extends AudioWorkletProcessor {
      process([[left, right = left]]) {
        if (left) this.port.postMessage(left.map((value, i) => (value + right[i]) / 2));
        return true;
      }
    });`;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode | AudioParam, ...rest: number[]) {
      if (to instanceof AudioDestinationNode && !window.__ear) {
        const { context } = this;
        const ear: NonNullable<Window['__ear']> = { context, kept: null, ready: false };
        window.__ear = ear;
        void context.audioWorklet.addModule(URL.createObjectURL(new Blob([hears], { type: 'text/javascript' }))).then(() => {
          const node = new AudioWorkletNode(context, 'ear', { numberOfInputs: 1, numberOfOutputs: 0 });
          node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => ear.kept?.push(data);
          join.call(this, node);
          ear.ready = true;
        });
      }
      return join.call(this, to, ...rest);
    } as typeof AudioNode.prototype.connect;
  });

  return async (seconds, meanwhile) => {
    await page.waitForFunction(() => window.__ear?.ready === true && window.__ear.context.state === 'running', null, { timeout: 20_000 });
    await page.evaluate(() => void (window.__ear!.kept = []));
    await meanwhile?.();
    await page.waitForFunction((seconds) => window.__ear!.kept!.length * 128 >= seconds * window.__ear!.context.sampleRate, seconds, { timeout: seconds * 4000 + 20_000 });
    const { text, rate } = await page.evaluate(() => {
      const { kept, context } = window.__ear!;
      window.__ear!.kept = null;
      const all = new Float32Array(kept!.length * 128);
      kept!.forEach((block, i) => all.set(block, i * 128));
      const bytes = new Uint8Array(all.buffer);
      let text = '';
      for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
      return { text: btoa(text), rate: context.sampleRate };
    });
    const bytes = Buffer.from(text, 'base64');
    return { air: new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)), rate };
  };
}

/** What there is of it about that note, and little of anything else. */
function about(air: Float32Array, rate: number, hz: number, q: number): Float32Array {
  const turn = (2 * Math.PI * hz) / rate;
  const wide = Math.sin(turn) / (2 * q);
  const [b, a1, a2] = [wide / (1 + wide), (-2 * Math.cos(turn)) / (1 + wide), (1 - wide) / (1 + wide)];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  return air.map((x) => {
    const y = b * (x - x2) - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  });
}

/**
 * How long after the loudest thing in it that comes again, seconds.
 *
 * What a far shore sends back is no louder than the lake is, and it is the same thing
 * once more. So it is not looked for by how loud it is, but by how like that it is;
 * and what is loud is a little like anything, so that is half taken off again.
 */
export function comesAgain({ air, rate }: Heard, lastsS = 0.05, notBeforeS = 0.25): number {
  // Every other dot of it is plenty for anything that has been over a lake, and a lake is mostly lower than this.
  const perS = rate / 2;
  const half = about(Float32Array.from({ length: air.length >> 1 }, (_, i) => air[2 * i]! + air[2 * i + 1]!), perS, 1100, 1.2);
  const long = Math.round(lastsS * perS);
  const near = Math.round(0.01 * perS);
  let [from, most] = [0, 0];
  for (let i = 0; i + near < half.length; i += near) {
    const loud = half.subarray(i, i + near).reduce((sum, value) => sum + value * value, 0);
    if (loud > most) [from, most] = [Math.max(0, i - near), loud];
  }
  const it = half.subarray(from, from + long);
  let best = { afterS: NaN, alike: 0 };
  for (let after = Math.round(notBeforeS * perS); from + after + long < half.length; after += 1) {
    let [both, own] = [0, 0];
    for (let i = 0; i < long; i += 1) {
      const then = half[from + after + i]!;
      both += it[i]! * then;
      own += then * then;
    }
    const alike = Math.abs(both) / own ** 0.25;
    if (alike > best.alike) best = { afterS: after / perS, alike };
  }
  return best.afterS;
}
