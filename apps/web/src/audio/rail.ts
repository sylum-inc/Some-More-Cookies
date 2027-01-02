/**
 * Somebody up on a rail at Copperline Halt, and what there is at the end of it.
 *
 *  - step   : the sole of a boot on steel. There is no ground in it at all, and a
 *             little of it goes off along the rail
 *  - joint  : where one rail stops and the next begins. Both ends are loose, so it
 *             is two knocks, and the plate that ought to hold them is in both
 *  - scuff  : the edge of a sole slipping, over on the side that they are going
 *  - down   : both feet in the ballast, one and then the other, and what that
 *             sends off down the bank
 *  - gantry : the one note there is in it, for a few seconds at a time, from over
 *             there. The air comes first, and then it finds it
 *
 * When there is a step, and whether it is on a joint, is the simulation's own
 * business.
 */

import { safeDisconnect } from './context.js';
import { safeFrequency } from './envelopes.js';
import type { LayerDeps } from './layer.js';
import { lerp, smoothstep } from './math.js';
import { SpatialEmitter, type SpatialQuality } from './spatial.js';
import { noiseLoop, Synth } from './synth.js';

/** What a rail rings at with its feet held down, and what a plate does that is loose on its bolts, hertz: most of it first. None of it is in tune with any of the rest. */
const RAIL: readonly number[] = [1187, 612, 2204, 3560, 5120];
const PLATE: readonly number[] = [748, 1265, 421, 276, 2110];

/** How much more of a plate there is than of anything that is only struck. */
const CLANKS = 2;

/** The note in the gantry. A tube with one end open has every other one of what a string has, which is what makes it hollow. */
export const TUBE_HZ = 331;
const TUBE: readonly (readonly [times: number, much: number])[] = [
  [1, 1],
  [3, 0.2],
  [5, 0.06],
];
/** How loud it is from right underneath, and the air that comes before it. */
const NOTE = 0.15;
const AIR = 0.32;
/** Seconds to find it, and to lose it again. */
const FINDS_S = 1.4;
const LOSES_S = 1.2;
/** From further off than this nobody could tell it from the wind. */
const CARRIES_M = 160;

export class RailKit {
  private readonly output: GainNode;
  private readonly synth: Synth;
  private readonly gantry: SpatialEmitter;
  private readonly over: Synth;
  /** When it might next find it. */
  private nextAt = 0;

  constructor(
    private readonly deps: LayerDeps,
    /** Where the gantry is heard. */
    outside: AudioNode,
    panningModel: SpatialQuality = 'auto',
  ) {
    const { ctx, destination } = deps;
    this.output = ctx.createGain();
    this.output.connect(destination);
    this.synth = new Synth(deps, this.output);
    this.gantry = new SpatialEmitter(ctx, outside, { panningModel, refDistance: 14, maxDistance: 1000 });
    this.over = new Synth(deps, this.gantry.input);
  }

  /** Where the gantry is. */
  place([x, y, z]: readonly [number, number, number]): void {
    this.gantry.setPosition(x, y, z, 0.001);
  }

  /** One foot put down in front of the other. `sure` is 0..1 how much they mean it. */
  step(joint: boolean, sure = 0.5, when?: number): number {
    const { synth } = this;
    const { ctx, rng } = this.deps;
    const t = synth.at(when);
    const hard = rng.range(0.8, 1.1) * lerp(0.8, 1.15, sure);
    const tune = rng.range(0.97, 1.03);
    const rings = (at: number, of: readonly number[], q: number, decay: number, peak: number, times = tune, to: AudioNode = this.output): number =>
      synth.modalRing(at, of.map((hz) => hz * times), q, decay, peak, to, 0.4);
    // The heel, and then all the rest of the sole.
    synth.thump(t, 132 * tune, 86, 0.018, 0.05, 0.11 * hard);
    synth.noiseBurst(t + 0.035, 1450 * rng.range(0.85, 1.2), 0.8, 0.008, 0.055, 0.055 * hard);
    const end = rings(t, RAIL, 48, 0.22, 0.9 * hard);
    if (!joint) return end;
    // Down on to one end, and the other one comes up and meets it. The weight in
    // it is all where a phone has nothing to play it with, and there is only so
    // hard that anything here can be struck, so what rings is turned up after.
    const clank = ctx.createGain();
    clank.gain.value = CLANKS;
    clank.connect(this.output);
    synth.thump(t, 98, 54, 0.03, 0.09, 0.2);
    rings(t, PLATE, 30, 0.2, 1, tune, clank);
    const again = t + rng.range(0.075, 0.105);
    synth.thump(again, 82, 50, 0.03, 0.08, 0.12);
    rings(again, PLATE, 26, 0.16, 0.85, 0.92, clank);
    // And that goes a good way off along it.
    const over = rings(again, RAIL, 170, 0.8, 0.8, 1, clank);
    synth.cleanupLater([clank], over - ctx.currentTime + 0.2);
    return over;
  }

  /** The side of a sole going, on whichever side it went. */
  scuff(way: -1 | 1, when?: number): number {
    const { ctx, rng } = this.deps;
    const { synth } = this;
    const t = synth.at(when);
    const side = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (side) {
      side.pan.value = way * 0.45;
      side.connect(this.output);
      synth.cleanupLater([side], 0.6);
    }
    const to = side ?? this.output;
    const hz = 1750 * rng.range(0.92, 1.1);
    synth.noiseBurst(t, hz, 15, 0.012, 0.075, 0.75, 'bandpass', hz * 0.8, to);
    // And both arms.
    return synth.noiseBurst(t + 0.03, 620, 0.7, 0.05, 0.17, 0.07, 'bandpass', 980, to, 'pink');
  }

  /** Off it, and into the ballast with both feet. `fell` is that they did not choose when. */
  down(fell: boolean, when?: number): number {
    const { synth } = this;
    const { rng } = this.deps;
    const t = synth.at(when) + (fell ? 0.17 : 0.24);
    const hard = fell ? 1.25 : 0.75;
    const stones = (at: number, many: number, over: number, loud: number, aside: number): number => {
      let end = at;
      for (let i = 0; i < many; i += 1) {
        // Most of them at once, and then fewer.
        const u = rng.next();
        end = Math.max(end, synth.grain(at + u * u * over, 0.5, 2500 * rng.range(0.6, 1.5), 1.2, 0.0004, 0.022 * rng.range(0.7, 1.5), 0.3 * loud * rng.range(0.35, 1), rng.range(0.8, 1.4), rng.range(-aside, aside)));
      }
      return end;
    };
    for (const [after, much] of [[0, 1], [rng.range(0.08, 0.13), 0.8]] as const) {
      synth.thump(t + after, 72, 42, 0.03, 0.07, 0.3 * hard * much);
      stones(t + after, 12, 0.09, hard * much, 0.3);
    }
    // What was only lying there goes on down without them.
    return stones(t + 0.16, fell ? 15 : 5, fell ? 1.1 : 0.5, 0.42 * hard, 0.7);
  }

  /** How hard it is blowing, and how far off the gantry is. Every step. */
  blow(wind: number, metres: number): void {
    const { ctx, rng } = this.deps;
    const t = ctx.currentTime;
    if (metres > CARRIES_M || t < this.nextAt) return;
    this.nextAt = this.moan(rng.range(3, 6.5), lerp(0.55, 1, smoothstep(0.5, 4, wind))) + rng.range(3, 11);
  }

  /** It finds the note, and holds it so many seconds, and lets go. */
  moan(holds: number, loud = 1, when?: number): number {
    const { ctx, mixer, rng } = this.deps;
    const { sampleRate } = ctx;
    const { peakScale } = mixer.shaping;
    const t = this.over.at(when);
    const [found, lost] = [t + FINDS_S, t + FINDS_S + holds];
    const over = lost + LOSES_S;
    const tune = rng.range(0.985, 1.015);
    const shaped = (level: number, from: number, to: number): GainNode => {
      const node = ctx.createGain();
      node.gain.setValueAtTime(0, t);
      node.gain.setValueAtTime(0, from);
      node.gain.linearRampToValueAtTime(level, to);
      node.gain.setValueAtTime(level, lost);
      node.gain.linearRampToValueAtTime(0, over);
      node.connect(this.over.output);
      return node;
    };
    const held = shaped(NOTE * loud * peakScale, t + FINDS_S * 0.35, found);
    // The wind is never quite the same from one moment to the next, and nor is it.
    const wanders = [[0.7, 7], [2.6, 4]].map(([hz, cents]) => {
      const turns = ctx.createOscillator();
      turns.frequency.value = hz! * rng.range(0.85, 1.2);
      const much = ctx.createGain();
      much.gain.value = cents!;
      turns.connect(much);
      return { turns, much };
    });
    const sources: AudioScheduledSourceNode[] = wanders.map(({ turns }) => turns);
    const nodes: AudioNode[] = [held, ...wanders.map(({ much }) => much)];
    for (const [times, much] of TUBE) {
      const note = ctx.createOscillator();
      const hz = safeFrequency(TUBE_HZ * times * tune, sampleRate);
      // It comes up to it from a little under, and slides off it at the end.
      note.frequency.setValueAtTime(hz * 0.985, t);
      note.frequency.linearRampToValueAtTime(hz, found);
      note.frequency.setValueAtTime(hz, lost);
      note.frequency.linearRampToValueAtTime(hz * 0.965, over);
      const level = ctx.createGain();
      level.gain.value = much;
      for (const wander of wanders) wander.much.connect(note.detune);
      note.connect(level).connect(held);
      sources.push(note);
      nodes.push(level);
    }
    for (const source of sources) {
      source.start(t);
      source.stop(over + 0.05);
    }
    const blown = shaped(AIR * loud * peakScale, t, t + FINDS_S * 0.6);
    const air = noiseLoop(this.deps, blown, 'pink', [['bandpass', TUBE_HZ * tune, 1.6], ['bandpass', TUBE_HZ * 2 * tune, 0.5]]);
    const { gain } = air.gain;
    gain.setValueAtTime(1, t);
    // Once there is a note there is less of everything else.
    gain.setTargetAtTime(0.4, found, 0.5);
    air.source.stop(over + 0.05);
    this.over.cleanupLater([...nodes, blown, air.gain, ...air.filters], over - ctx.currentTime + 0.2);
    return over;
  }

  dispose(): void {
    this.gantry.dispose();
    safeDisconnect(this.output);
  }
}
