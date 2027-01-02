/**
 * Convolution reverb send, fed by procedurally generated impulse responses.
 *
 * One shared reverb bus; every submix sends into it at a fixed ratio. That is
 * a lot cheaper than per-layer convolvers and it is also more convincing —
 * the fire and the machine sharing one space is what makes them feel co-located.
 */

import { clamp01 } from './math.js';
import { safeDisconnect, toAudioBuffer } from './context.js';
import type { ImpulseSpec, SpaceType } from './impulse.js';
import { ImpulseCache } from './impulse.js';
import type { BusName } from './buses.js';

/** How much of each submix is sent into the shared reverb. */
export const DEFAULT_REVERB_SENDS: Readonly<Record<BusName, number>> = Object.freeze({
  ambience: 0.12, // already spacious; too much send turns it to mush
  fire: 0.28,
  machine: 0.35, // machinery in a shed lives or dies on its room
  foley: 0.22,
  ui: 0, // interface sound is non-diegetic and stays dry
  voice: 0.18,
});

export interface ReverbOptions {
  space: SpaceType;
  /** Overall reverb return level, 0..1. */
  wet: number;
  /** Rolls off the top of the return so tails sit behind the dry signal. */
  dampingHz: number;
}

export const DEFAULT_REVERB_OPTIONS: Readonly<ReverbOptions> = Object.freeze({
  space: 'openForest',
  wet: 0.35,
  dampingHz: 7000,
});

/** One space: how much of what is sent goes into it, and what it does to that. */
interface Space {
  readonly gate: GainNode;
  readonly convolver: ConvolverNode;
}

export class ReverbBus {
  /** Connect submix sends here. */
  readonly input: GainNode;
  private within: Space;
  /** Wherever they have just come from, and when the last of it will have died away there. */
  private leaving: (Space & { readonly until: number })[] = [];
  private readonly tone: BiquadFilterNode;
  private readonly output: GainNode;
  private readonly cache: ImpulseCache;
  private currentSpace: SpaceType;
  private wetLevel: number;

  constructor(
    private readonly ctx: BaseAudioContext,
    destination: AudioNode,
    options: Partial<ReverbOptions> = {},
    cache: ImpulseCache = new ImpulseCache(),
  ) {
    const opts: ReverbOptions = { ...DEFAULT_REVERB_OPTIONS, ...options };
    this.cache = cache;
    this.currentSpace = opts.space;
    this.wetLevel = clamp01(opts.wet);

    this.input = ctx.createGain();
    this.input.gain.value = 1;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = opts.dampingHz;
    this.output = ctx.createGain();
    this.output.gain.value = this.wetLevel;

    this.tone.connect(this.output);
    this.output.connect(destination);
    this.within = this.make(this.currentSpace);
  }

  private make(space: SpaceType): Space {
    const impulse = this.cache.get(space, this.ctx.sampleRate);
    const gate = this.ctx.createGain();
    const convolver = this.ctx.createConvolver();
    convolver.normalize = false; // each says for itself how loud it is
    convolver.buffer = toAudioBuffer(this.ctx, impulse.channels, impulse.sampleRate);
    this.input.connect(gate);
    gate.connect(convolver);
    convolver.connect(this.tone);
    return { gate, convolver };
  }

  get space(): SpaceType {
    return this.currentSpace;
  }

  get wet(): number {
    return this.wetLevel;
  }

  specFor(space: SpaceType): ImpulseSpec {
    return this.cache.specFor(space);
  }

  /**
   * Somewhere else. What has already sounded goes on ringing where it was and
   * what comes next rings in here, so nothing is cut off on the doorstep.
   */
  setSpace(space: SpaceType, overSeconds = 0.15): void {
    if (space === this.currentSpace) return;
    const now = this.ctx.currentTime;
    const over = Math.max(overSeconds, 0.01);
    const was = this.within;
    const { durationSeconds, preDelaySeconds } = this.cache.specFor(this.currentSpace);
    this.currentSpace = space;
    this.within = this.make(space);
    for (const [{ gate }, from, to] of [[was, was.gate.gain.value, 0], [this.within, 0, 1]] as const) {
      gate.gain.cancelScheduledValues(now);
      gate.gain.setValueAtTime(from, now);
      gate.gain.linearRampToValueAtTime(to, now + over);
    }
    this.leaving.push({ ...was, until: now + over + preDelaySeconds + durationSeconds });
  }

  /** Takes down wherever it has gone quiet. */
  tidy(now: number): void {
    if (this.leaving.length === 0) return;
    for (const { gate, convolver, until } of this.leaving) {
      if (now < until) continue;
      safeDisconnect(gate);
      safeDisconnect(convolver);
    }
    this.leaving = this.leaving.filter(({ until }) => now < until);
  }

  setWet(wet: number, smoothingSeconds = 0.1): void {
    this.wetLevel = clamp01(wet);
    this.output.gain.setTargetAtTime(this.wetLevel, this.ctx.currentTime, Math.max(smoothingSeconds, 1e-3));
  }

  setDamping(hz: number): void {
    this.tone.frequency.setTargetAtTime(Math.max(hz, 200), this.ctx.currentTime, 0.05);
  }

  /** Build the per-bus send node for `bus`. Returns null when the bus is dry by design. */
  createSend(bus: BusName, source: AudioNode, amount = DEFAULT_REVERB_SENDS[bus]): GainNode | null {
    if (amount <= 0) return null;
    const send = this.ctx.createGain();
    send.gain.value = amount;
    source.connect(send);
    send.connect(this.input);
    return send;
  }

  dispose(): void {
    safeDisconnect(this.input);
    for (const { gate, convolver } of [this.within, ...this.leaving]) {
      safeDisconnect(gate);
      safeDisconnect(convolver);
    }
    safeDisconnect(this.tone);
    safeDisconnect(this.output);
  }
}
