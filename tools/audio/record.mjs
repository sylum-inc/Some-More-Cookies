/**
 * What the game really sounds like, written down on its way to the speakers.
 *
 *   npm run look:build -- now
 *   npm run audio:record -- now cicada_bottoms                       half a minute of a night there
 *   npm run audio:record -- now longlight_shore foghorn boat_engine  and those two, in turn
 *   npm run audio:record -- now longlight_shore all --no-fire        every one it has, with the fire turned down
 *   npm run audio:record -- now copperline_halt freight_train --seconds 200
 *
 * `soundscape.mjs` works the sound out, so it can be asked a hundred things in a
 * minute, and what it leaves out is the reverb and most of what puts something
 * behind you. This is the game itself in a browser, by a fire at half past ten,
 * and it takes as long as it lasts. Each goes into `artifacts/audio/` as a WAV,
 * and how loud it was is said here.
 *
 * It is also where a browser gets to refuse something that the simulator let by.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { artifactPath, relative } from '../lib/io.mjs';
import { open } from '../look/world.mjs';
import { encodeWav } from './plot.mjs';

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at < 0 ? null : args.splice(at, 1)[0];
};
const noFire = flag('--no-fire') !== null;
const secondsAt = args.indexOf('--seconds');
const seconds = secondsAt < 0 ? 15 : Number(args.splice(secondsAt, 2)[1]);
const [build, campsite, ...wanted] = args;
if (!build || !campsite) throw new Error('npm run audio:record -- <build> <campsite> [far-off sounds, or all] [--no-fire] [--seconds 15]');

/** In the page, before there is anything else in it: an ear on whatever is joined to the speakers. */
function listen() {
  const join = AudioNode.prototype.connect;
  const hears = `registerProcessor('ear', class extends AudioWorkletProcessor {
    process([[left, right = left]]) {
      if (left) this.port.postMessage([left.slice(), right.slice()]);
      return true;
    }
  });`;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && !window.__ear) {
      const { context } = this;
      window.__ear = { context, kept: null, ready: false };
      void context.audioWorklet.addModule(URL.createObjectURL(new Blob([hears], { type: 'text/javascript' }))).then(() => {
        const ear = new AudioWorkletNode(context, 'ear', { numberOfInputs: 1, numberOfOutputs: 0 });
        ear.port.onmessage = ({ data }) => window.__ear.kept?.push(data);
        join.call(this, ear);
        window.__ear.ready = true;
      });
    }
    return join.call(this, to, ...rest);
  };
}

const dB = (amplitude) => (amplitude > 0 ? (20 * Math.log10(amplitude)).toFixed(1) : 'nothing');

const world = await open(build);
// As small and as plain as it goes. Without a graphics card the picture is what takes the time, and nobody is looking.
const { page, context } = await world.visit(campsite, { hour: 'night', width: 320, height: 180, quality: 'low', before: listen });
// It takes somebody touching it before a browser lets it make any noise.
await page.mouse.click(160, 100);
await page.waitForFunction(() => window.__ear?.ready);
const has = await page.evaluate((quiet) => {
  const { store, player } = window.__someMore;
  if (quiet) store.updateAudio({ fire: 0 });
  player.moveTarget = null;
  const { place, options } = store.state.ritual;
  place.untilDistant = 1e6;
  window.__farOff = options.world.place.distant;
  return window.__farOff.map(({ id }) => id);
}, noFire);
const asked = wanted[0] === 'all' ? has : wanted;
for (const id of asked) if (!has.includes(id)) throw new Error(`Nobody has ever heard ${id} at ${campsite}. There is ${has.join(', ')}.`);
await page.waitForTimeout(3500);

const outDir = artifactPath('audio');
mkdirSync(outDir, { recursive: true });

async function record(name, forS) {
  const { rate, left, right } = await page.evaluate(async (forS) => {
    const ear = window.__ear;
    const from = ear.context.currentTime;
    ear.kept = [];
    while (ear.context.currentTime < from + forS) await new Promise((on) => setTimeout(on, 100));
    const { kept } = ear;
    ear.kept = null;
    const side = (which) => {
      const all = new Int16Array(kept.length * 128);
      kept.forEach((block, i) => block[which].forEach((v, k) => (all[i * 128 + k] = Math.max(-1, Math.min(1, v)) * 32767)));
      const bytes = new Uint8Array(all.buffer);
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(text);
    };
    return { rate: ear.context.sampleRate, left: side(0), right: side(1) };
  }, forS);
  const channels = [left, right].map((text) => {
    const bytes = Buffer.from(text, 'base64');
    return Float32Array.from({ length: bytes.length >> 1 }, (_, i) => bytes.readInt16LE(i * 2) / 32768);
  });
  const path = join(outDir, `real-${name}.wav`);
  writeFileSync(path, encodeWav(channels, rate));
  let [sum, peak] = [0, 0];
  for (const channel of channels) {
    for (const v of channel) {
      sum += v * v;
      peak = Math.max(peak, Math.abs(v));
    }
  }
  process.stdout.write(`${relative(path)}  ${forS} s  ${dB(Math.sqrt(sum / channels[0].length / 2))} dB rms  ${dB(peak)} dB peak\n`);
}

if (asked.length === 0) await record(campsite, 30);
for (const id of asked) {
  await page.evaluate((id) => {
    const { place, weather, options } = window.__someMore.store.state.ritual;
    const far = window.__farOff.find((one) => one.id === id);
    // It is the only one there is, and it is due, and whatever it waits for has come.
    options.world.place.distant = [{ ...far, minGapSeconds: 0 }];
    Object.assign(weather, { skyEvent: far.during ?? 'none', skyEventAge: 100, skyEventSeconds: 1e6 });
    if (far.windMs) weather.windSpeed = Math.max(weather.windSpeed, far.windMs * 1.3);
    place.untilDistant = 0;
  }, id);
  await page.waitForFunction((id) => {
    const { place } = window.__someMore.store.state.ritual;
    const heard = place.lastHeard.has(id);
    if (heard) place.untilDistant = 1e6;
    return heard;
  }, id);
  await record(id, seconds);
}
await context.close();
await world.done();
if (world.errors.length > 0) {
  process.stderr.write(`The page had something to say about it:\n  ${[...new Set(world.errors)].join('\n  ')}\n`);
  process.exitCode = 1;
}
