/**
 * What the pages and the buttons sound like.
 *
 * There has been a slider for this in Settings since there were sliders, and
 * nothing on the other end of it. Paper when a page opens, paper the other way
 * when it shuts, a small key when something is pressed, a smaller one for each
 * notch of a slider, and two soft notes when a line of text gives way to the
 * next, which is how anybody of a certain age knows there was one.
 */

import type { LayerDeps } from './layer.js';
import { applyPercussive, safeFrequency, shapePercussive } from './envelopes.js';

export type PageSound = 'open' | 'shut' | 'press' | 'notch' | 'next';

export class PagesKit {
  constructor(private readonly deps: LayerDeps) {}

  play(sound: PageSound): void {
    const at = this.deps.ctx.currentTime + 0.004;
    if (sound === 'open') this.paper(at, 1500, 3600, 0.17, 0.12);
    else if (sound === 'shut') this.paper(at, 2900, 1100, 0.13, 0.1);
    else if (sound === 'next') {
      this.note(at, 659, 0.045, 0.05);
      this.note(at + 0.055, 988, 0.07, 0.045);
    } else {
      const soft = sound === 'notch';
      this.key(at, soft ? 3400 : 2300, soft ? 0.09 : 0.42, soft ? 0.006 : 0.014);
      if (!soft) this.note(at, 320, 0.02, 0.05);
    }
  }

  /** One sheet over another: noise, with the pitch of it going the way the page does. */
  private paper(at: number, from: number, to: number, lasts: number, peak: number): void {
    const { ctx, bank, rng, mixer } = this.deps;
    const source = ctx.createBufferSource();
    source.buffer = bank.loop('pink');
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(safeFrequency(from, ctx.sampleRate), at);
    filter.frequency.exponentialRampToValueAtTime(safeFrequency(to, ctx.sampleRate), at + lasts);
    const gain = ctx.createGain();
    const loud = peak * mixer.shaping.peakScale * 3;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud, at + lasts * 0.35);
    gain.gain.linearRampToValueAtTime(loud * 0.4, at + lasts * 0.6);
    gain.gain.linearRampToValueAtTime(0, at + lasts);
    source.connect(filter);
    this.out(filter, gain);
    source.start(at, rng.range(0, 1));
    source.stop(at + lasts + 0.02);
  }

  private key(at: number, hz: number, peak: number, decay: number): void {
    const { ctx, bank, rng, mixer } = this.deps;
    const source = ctx.createBufferSource();
    source.buffer = bank.grainForBrightness(0.7);
    source.playbackRate.value = rng.range(0.95, 1.08);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.value = safeFrequency(hz, ctx.sampleRate);
    const gain = ctx.createGain();
    const end = applyPercussive(gain.gain, at, shapePercussive({ attack: 0.001, decay, peak }, mixer.shaping));
    source.connect(filter);
    this.out(filter, gain);
    source.start(at);
    source.stop(end + 0.02);
  }

  private note(at: number, hz: number, decay: number, peak: number): void {
    const { ctx, mixer } = this.deps;
    const tone = ctx.createOscillator();
    tone.type = 'triangle';
    tone.frequency.value = hz;
    const gain = ctx.createGain();
    const end = applyPercussive(gain.gain, at, shapePercussive({ attack: 0.003, decay, peak }, mixer.shaping));
    this.out(tone, gain);
    tone.start(at);
    tone.stop(end + 0.02);
  }

  private out(from: AudioNode, gain: GainNode): void {
    from.connect(gain);
    gain.connect(this.deps.destination);
  }
}
