# Audio engine

A fully procedural WebAudio engine. **There are no audio assets in this project
and none can be added** — every sound here is synthesised at runtime from
oscillators, JS-generated noise buffers, biquad filters, envelopes and
convolution with impulse responses that are also generated in JS.

Nothing is created at import time. Constructing an `AudioEngine` touches no
browser API; an `AudioContext` is created only inside `resume()`, which browsers
require to be called from a user gesture. Which part of one that is depends on what
it is made with: a mouse button going down, a finger being *lifted*, any key but Escape.
`App.tsx` asks at all of them until there is a sound. That is also what makes the whole
module importable and testable in Node.

```ts
import { AudioEngine, ambienceFromCampsite } from './audio/index.js';

const { id, ambience } = campsite; // its own file, in packages/content
const engine = new AudioEngine({ seed: id, ambienceProfile: ambienceFromCampsite(id, ambience) });

startButton.addEventListener('click', async () => {
  if (await engine.resume()) engine.startBeds();
});

// every simulation frame — allocates nothing:
engine.setFireState({ intensity, emberHeat, fuelLoad, windSpeed, crackleRate });
engine.ambience?.setWind(windMs, null);
engine.listenerUpdate(cameraPosition, cameraForward, cameraUp);
```

---

## Files and public surface

### `index.ts`
Barrel. Everything below is re-exported from here except `testing.ts` and
`offline.ts`, which are deliberately excluded so the headless harness never
reaches the bundle.

### `engine.ts` — `AudioEngine`
| Member | Purpose |
| --- | --- |
| `new AudioEngine(options?)` | Never touches WebAudio. |
| `resume(): Promise<boolean>` | Lazily creates the context and builds the graph. `false` = unsupported/blocked. |
| `suspend()`, `close()` | Pause; full teardown (re-`resume()`able). |
| `status`, `context`, `initialized`, `AudioEngine.supported` | Lifecycle inspection. |
| `mixer` | The `MixerState` (see below). |
| `setBusVolume(bus, 0..1)`, `getBusVolume`, `setMasterVolume`, `getMasterVolume` | Per-bus and master level. |
| `setMuted`, `toggleMute`, `muted` | Global mute. |
| `setReducedAudioIntensity(bool)`, `reducedAudioIntensity` | Accessibility. |
| `snapshot()` | Serialisable mixer state for settings persistence. |
| `fire`, `ambience`, `water`, `insects`, `far`, `machine`, `foley`, `radio`, `otherRadio`, `wildlife`, `reverb`, and a getter for each of the kits further down | The layers (null before `resume()`). `otherRadio` is the one that somebody left on, at the one campsite where there is such a thing. |
| `setFireState`, `setFallingState`, `setSizzleState` | Hot-path passthroughs. |
| `startBeds()`, `stopBeds()` | Start/stop the fire and the wind. The water and whatever sings are there once they have been given a place. |
| `setAmbienceProfile(profile)`, `setSpace(space, wet?)` | Campsite change. |
| `setIndoors('hut' \| 'tree' \| null)` | In under a roof, or out again. What is out there (`ambience`, `fire`, `machine`) goes through a high shelf on its way to the master and to the reverb, the space is `indoorSmall` however often the campsite's own is set meanwhile, and under an iron roof the rain is heard on that as well, by way of `foley`, which is in there with them. Inside a tree it is all but dead, and there is no roof to hear. |
| `listenerUpdate(pos, forward, up)` | Listener transform. |
| `setFirePosition`, `setMachinePosition` | Move the built-in emitters. |
| `placeRadio('own' \| 'other', x, y, z, under)` | Where a set is, and what it is under. Each has a high shelf of its own: a set in the hut is heard out here through the wall, and one that is in there with somebody is not, whatever the ambience bus is doing to the rest of the night. |
| `createEmitter(bus, opts?)`, `releaseEmitter`, `emitterCount` | Ad-hoc positioned sources. |
| `busInput(bus)` | The bus `GainNode`, for custom routing. |
| `pump(now?)` | Drives stochastic scheduling. Automatic on a timer unless `pumpIntervalMs: 0`. |

Options: `contextFactory`, `sampleRate`, `seed` (number or string), `spatialQuality`,
`spatialiseLayers`, `ambienceProfile`, `reverb`, `mixer`, `noiseBank`, `fire`,
`ambience`, `machine`, `foley`, `radio`, `wildlife`, `pumpIntervalMs`.

**Graph**

```
layer ─▶ [SpatialEmitter ─▶ PannerNode] ─▶ bus gain ─┬─▶ master gain ─▶ limiter ─▶ destination
                                                     └─▶ reverb send ─▶ convolver ─▶ tone ─┘
```

The limiter (`DynamicsCompressorNode`) is a safety net, not a mix tool: it
guarantees no combination of simulation state can produce a painful peak.

### `buses.ts` — mixer state machine (pure)
`BUS_NAMES` = `ambience | fire | machine | foley | ui | voice`, plus
`BUS_DESCRIPTIONS` (settings-UI copy) and `DEFAULT_BUS_VOLUMES`.
`MixerState` holds volumes, mute and the reduced-intensity flag, emits
`MixerChange` notifications, and exposes `busGain`, `masterGain`,
`effectiveGain`, `isSilent`, `snapshot`/`restore`/`reset`. It knows nothing
about WebAudio, so bus behaviour is fully testable headlessly and volumes set
before `resume()` are not lost. `volumeToGain`/`gainToVolume` implement the
squared fader curve (a 0.5 slider lands near −12 dB).

### `fire.ts` — `FireBed`
`FireAudioState`, `FireVoiceParams`, `createFireVoiceParams()`,
`mapFireState(state, out)` (pure, allocation-free), `MAX_CRACKLE_RATE`.
`FireBed`: `start`, `stop`, `setState`, `crackleNow`, `pump`, `state`, `params`,
`cracklesScheduled`, `dispose`.

### `ambience.ts`: `NightAmbience`
The air: the wind, what it is in, and how quiet it is when there is none.
`AmbienceProfile` and its parts (`WindCharacter`, `RoomToneCharacter`, `ReverbCharacter`:
what sort of a place it is, how much of anything goes round it, and how much of what is a long
way off does),
`DEFAULT_AMBIENCE_PROFILE`, `resolveAmbienceProfile(input, base?)`,
`ambienceFromCampsite(id, spec)`, which reads a campsite's own file, `inTheWind(material)`,
which reads the one sentence in it about what the wind is in, and the pure curves
`windLevel`, `windCutoff` and `frontLevel`.
`NightAmbience`: `start`, `stop`, `setProfile`, `setWind(windMs, front | null)`, `hold(forS)`,
`running`, `profile`, `dispose`.

### `water.ts`: `WaterBed`
The water, by what it does, from where it is: `running`, `rushing`, `tidal`, `lapping`,
`slow`, under the stones, and steam out of the ground. A tarn is still, and has nothing. A
creek is as loud as it is `high` tonight, and with little in it there is nothing that falls.
`WaterBed`: `place(there | null)`, `setState(x, z, chop)`, `turn(semitones, forS?)`,
`hurry(forS)`, `hold(forS)`, `heard`, `pump`, `dispose`.

### `insects.ts`: `InsectChorus`
Whoever sings all night. `WHO_SINGS` is by campsite: what each one sings, where it is, how
loud, how often, and on what sort of a night. Ashfall has nobody, because its file says so.
`InsectChorus`: `place(id, perches)`, `setState(evening)`, `hush(forS, together)`, `stop`,
`singing`, `many`, `pump`, `dispose`.

### `far.ts`: `FarKit`
What is heard from a long way off: `FAR`, forty-one of them by the id they have in the
campsite's file, each with the sentence it was made from over it. `DOES_TO_THE_BEDS` is
for the ones that are something happening to a sound that was going already. Five are
calls that somebody else here has: the loon, the curlew, the coyotes, a cow and thunder. And
three are a line of wind on its way over, which is not played at all. The simulation sends
one (`bringTheWind`), and it is heard because the wind is. Three more in `FAR`
are not heard on any night but come of something that takes place (a snowfield that lets go; a storm, and the
fence under it), and the bridge plays them when the simulation says that it has got that far.
`FELT_MS` says which are felt, and for how long.
`FarKit`: `play(id, { at, to })`, which says when it will be over, `stop`, `dispose`.
**A new far-off sound in a manifest has to be one of those four things**, and there is a
test that fails until it is.

### `machine.ts` — `MachineKit` (SM-01)
Pure data: `RELAY_CHARACTERS` / `relayCharacter(index)` / `RELAY_COUNT`,
`BEEP_KINDS` / `BEEP_SPECS`, `fanCurve(speed, out)` / `createFanCurve` /
`FAN_MAX_RPM` / `FAN_BLADES`, `frostTickRate(intensity)`,
`COMPRESSOR_HARMONICS`, `compressorFrequencies(mainsHz, slip)`.

Methods (each returns the audio-clock time it finishes, and takes an optional
`when` for scheduling ahead):
`latchClunk()`, `switchDetent()`, `leverThrow()`, `relayClick(index)`, `compressorStart()`,
`compressorStop()`, `fanRamp(targetSpeed, rampSeconds?)`,
`refrigerantFlow(when?, duration?)`, `frostCrackle(intensity)`,
`completionTone()`, `beep(kind)`, `crtWhine(on)`, `doorOpen()`, `doorShut()`,
`vaporRelease(when?, strength?)`, plus `pump`, `compressorRunning`, `fanSpeed`,
`fanParams`, `frostIntensity`, `crtOn`, `dispose`.

### `radio.ts` — `RadioKit`
Pure data and maths: `RadioBandKind`, `RadioSegmentKind`, `RadioAudioState` /
`DEFAULT_RADIO_STATE`, `RadioProgramme`, `BandCharacter` / `BAND_CHARACTERS` /
`bandCharacter(band)`, `RadioVoiceParams` / `createRadioVoiceParams()` /
`mapRadioState(state, out)` (pure, allocation-free), and the level ceilings
`RADIO_HISS_PEAK`, `RADIO_PROGRAMME_PEAK`, `RADIO_WHISTLE_PEAK`.

`RadioKit`: `setPower(on)`, `bandChange()`, `setReception(partial)`,
`playSegment('primary' | 'bleed', programme | null)`, `segmentOf(slot)`,
`intoIt(slot)` (seconds), `hearBehind(what | null)` (something in the room that
the station is playing in), plus `pump`, `powered`, `state`, `params`,
`programmeEvents`, `dispose`.

Routed to the **`ambience`** bus, through its own `SpatialEmitter` — the radio
is an object that stands somewhere, so it is placed like one. It does not get a bus
of its own: it already has a diegetic volume knob (`RadioState.volume`), and one
more fader in the settings screen would be a knob to explain rather than a knob
anyone wants.

### `stations.ts`, and what it is put together from
What a station plays, as its campsite's file has it (`plays`).
`SCORES[sound](seed, seconds, particulars)` is a `Score`: who plays what, when, for how long and how
loud, and who says what in between, in order, and the same one from the same seed. It is a list, so
it can be tested without a sound being made.

| File | What is in it |
| --- | --- |
| `score.ts` | What is written down: `Played`, `Spoken`, and for the set itself when there is anybody there (`onAir`) and how much of the static they hold down (`quiets`). `Sheet` is for writing on. `laidOut`, `paced` and `goesEven` have a piece come home when its time is up, and not before. |
| `tunes.ts` | Chords as they are pencilled over the music, and a tune over them that asks something, answers it, asks again and comes home. |
| `records.ts` | Fourteen ways of playing, from a tape going round to a brass band. |
| `signals.ts` | What goes by a rule: Morse, the minute, six pips, a buzz, a music box, a carrier. |
| `talk.ts` | Whoever is talking, given their time: a breath at a comma, a longer one at a full stop, and the button of a set that somebody is holding. |
| `words.ts` | How each word sounds, written down by hand. **A word that is not in there is not said.** |
| `speakers.ts` | Twenty-eight people. What makes one of them nobody else is how high they speak and how far up and down that goes, how far it is from there to their lips, how much of it is breath, and how long they take. |
| `saying.ts` | The mouth. `Speaking` works out a phrase a few words at a time. |
| `instruments.ts`, `players.ts` | One note of each, sample by sample (`noteOf(bank, by, which)`), and how it is played. It is played at the speed that makes it the height it is wanted at. |
| `bandstand.ts` | Plays a score from wherever it has got to (`play(score \| null, into)`, `into`, `pump(now)`). It takes what is coming up half a second ahead, thinks of what is said two seconds before it is, and makes no more than one note in one go, because a picture is drawn meanwhile. |

### `creatures.ts` and `wildlife.ts`: `WildlifeKit`
`CREATURES` is what each of the animals says, out of what its own campsite's file says it
sounds like, and how it is heard getting about: `says`, `or`, `alarm`, `loud`, `nearM`,
`often`, `once`, `answers`, `heavy`, `hushed`. `creatureOf(id)` is that, and somebody who
says nothing for one that is not in there. `FAR_OFF` is the few of them that are heard from
further off than they can be seen.
Pure, in `wildlife.ts`: `offTheRest(individualId)`, `PHASE_MOVEMENT_RATE` / `movementRate`,
`PHASE_CALL_RATE` / `callRate`, `WILDLIFE_AUDIBLE_METRES`, `distanceCutoffHz`.

`WildlifeKit`: `setAnimals(list)`, `setWatched(on, x, y, z)`, `call(animal)`, `move(animal,
effort)`, `startle(animal)`, `tookObject(...)`, plus `start`, `pump`, `watched`, `tracked`,
`dispose`. Also on the **`ambience`** bus; it owns a pool of `SpatialEmitter`s because every
animal is somewhere different.

### `falling.ts`, `calling.ts`, `soak.ts`, `mothsheet.ts`, `shadowplay.ts`, `register.ts`, `listening.ts`, `whistle.ts`, `rail.ts`
One kit each, on the **`ambience`** bus, and each file starts with a list of what is
in it. `falling.ts` is rain, snow and thunder. `calling.ts` is a clap, a voice, the
loon, and what the narrows, the slot, the wash and the headwall send back (`Echoes`), which
anything loud asks for by also playing into `carries`. `soak.ts` is the hot tub at Ashfall: the pipe, the
note of the box as it fills, and the hole. `mothsheet.ts` is the sheet at Pine Hollow
and whoever is on it. `shadowplay.ts` is what answers a shadow at Lantern Mesa: coyotes
several ridges over, who start as one, become six and stop in the middle of a note, and
something small drumming its feet. `register.ts` is the tin at Meltwater Cirque, the book in
it and a pencil that is as loud as it is quick, and is on **`foley`**, because all of that is
in their hands. `listening.ts` is the wind in the wall at Foxglove Fells, to an ear that is
against it: the five gaps that are nearest, each of them breath and as much of a note as there
is in that, the one that whistles, and a curlew that answers. `whistle.ts` is a blade of
grass at Sweetgrass Coulee, being picked, flapping, hissing and at last speaking, and a cow
that has heard it. `rail.ts` is a boot on a rail at Copperline Halt, the clank where two of
them meet, coming off into the ballast, and the one note that the wind finds in the gantry, for
anybody who has walked out to it. The levels in those last seven were set against the fire's,
which is 0.15 rms from the log.

**One-shots stop at the mixer's ceiling, which is 1.** Asking `Synth` for a peak of 2 gives 1,
and says nothing. What has to be louder than that goes through a gain of its own afterwards, as
the clank does.

### `calls.ts`
A call written down as somebody would whistle it: a `Line` of corners, each so far in, so
high and so loud. `sing` plays one, `say` plays several one after another, and `again` is so
many of the same. `Sung` is whose mouth it is in: its partials or its wave, what shape the
mouth is, how rough, and how much of it is breath. Curlews, a loon, a howl and some yips are
written down in it already.

### `foley.ts` — `FoleyKit`
`SizzleState`, `SizzleParams`, `sizzleParams(state, out)` (pure),
`FOOTSTEP_MATERIALS` / `FOOTSTEP_SPECS` / `footstepSpec`, `STICK_ACTIONS`.
`floorOf(ground)` is what a campsite's floor is to walk on, and `inWeather(floor, weather)`
is what that is in the rain or the snow. Which of them anybody is on just now is
`scene/underfoot.ts`: boards, ballast, stone, water, or the floor. On a ladder it is `iron`,
which rings, and a `ring` in its spec says for how long.
Methods: `startSizzle`, `stopSizzle`, `setSizzleState`, `pump`,
`ignitionWhoosh(scale?)`, `blowOut(strength?)`, `grahamSnap()`,
`chocolateFracture()`, `squish(strength?)`, `stickHandling(action)`,
`footstep(material, intensity?)`, `creak(intensity?)` for a board that is loose,
`plop(size?, loud?)` for anything that goes into the water, `skip(fast?, loud?, ruffled?)` for
a stone that touches it and goes on (the faster, the higher), `dispose`.

### `spatial.ts`
`SpatialEmitter` (`input`, `panner`, `setPosition`, `setOrientation`, `setGain`,
`attach(node)`, `attachMediaStream(stream)`, `detachMediaStream`, `dispose`),
`updateListener(ctx, pos, forward, up)`, and the pure helpers
`computeDistanceGain`, `choosePanningModel`, `orthonormalizeBasis`,
`normalizeVec3`, `crossVec3`, `dotVec3`, `distanceBetween`,
`DEFAULT_SPATIAL_OPTIONS`, `HRTF_SOURCE_BUDGET`.

### `impulse.ts` / `reverb.ts`
`SPACE_TYPES` (`openForest`, `clearing`, `canyon`, `snowfield`, `indoorSmall`),
`SPACE_PRESETS`, `ImpulseSpec`, `generateImpulseResponse(spec, sampleRate, seed)`,
`impulseSampleCount`, `tailEnvelope`, `mixingTimeSeconds`, `ImpulseCache`.
`ReverbBus` (`input`, `setSpace`, `setWet`, `setDamping`, `createSend`, `tidy`,
`space`, `wet`, `dispose`) and `DEFAULT_REVERB_SENDS`. `setSpace` puts the new space
beside the old one and hands over to it in 0.15 s. What was sent to the old one rings
on there until its tail is over, and then `tidy` takes it down.
`ImpulseSpec.gain` is how loud the tail of something that goes on is next to what was sent
in, and the gain of an early reflection is how loud that one is. So 1 is as loud as the
thing itself, whatever the tail's length and the sample rate are.

### `noise.ts` / `buffers.ts`
`fillWhiteNoise`, `fillPinkNoise`, `fillBrownNoise`, `fillBlueNoise`,
`fillVelvetNoise`, `fillGrain`, `fillImpulseTrain`, `generateNoise`,
`crossfadeLoopInPlace`, `loopEndFor`, `normalizeInPlace`, and the analysis
helpers `peakOf`, `rmsOf`, `zeroCrossingRate`, `windowedRms`, `correlation`.
`turnOf(shape)` is one turn of anything that goes round, worked out once, and
`after(turns, turn)` is where it has got to: ten times as quick as asking `Math.sin`.
`fillBubbles` is a great many small notes that each go up as they go, which is what
running water is.
`NoiseBank` caches the `AudioBuffer`s (`loop`, `loopEnd`, `grain`,
`grainForBrightness`, `velvet`) that every layer shares, and `made(name, seconds, fill)`
keeps anything else that is worth making once.

### `envelopes.ts`, `math.ts`, `rng.ts`, `voices.ts`, `synth.ts`, `layer.ts`, `context.ts`
Envelope maths (`percussiveValueAt`, `adsrValueAt`, `timeConstantForDecay`,
`tailSeconds`, `applyPercussive`, `applyAttackHold`, `applyRelease`,
`shapePercussive`, `FULL_INTENSITY`/`REDUCED_INTENSITY`); scalar helpers
(`math.ts`, re-exported as `audioMath`); the seeded RNG and
`poissonInterval`/`hashSeed`; pooling and scheduling (`ObjectPool`,
`PoissonScheduler`, `LookaheadWindow`, `GrainVoicePool`); the shared one-shot
primitives (`Synth`); the layer dependency bundle (`LayerDeps`); and the
context guards (`createAudioContext`, `isAudioContextSupported`,
`toAudioBuffer`, `safeStop`, `safeDisconnect`, `connectChain`).

### `testing.ts` / `offline.ts` (not exported from `index.ts`)
`FakeAudioContext` and friends: a headless WebAudio stand-in that records every
`AudioParam` automation event and every source start/stop, so scheduling can be
asserted exactly. `createFakeAudioContext()`.

`offline.ts` is the other half: `renderOffline(ctx, seconds)` evaluates that
recorded graph into real stereo PCM, so a test can assert on *sound* rather than
on call counts — level, pitch, stereo placement, spectral balance, envelope
shape, sample-exact determinism. It models param automation (including
`setTargetAtTime` starting from wherever the param genuinely is, and signals
connected into a param), RBJ biquads, oscillators, buffer sources with looping
and playback rate, both panners, delay, convolution and the compressor. It renders HRTF as
equal-power panning. Next to that, a browser has what comes from somewhere about four
decibels louder below 400 Hz, and duller on top. It works out nothing that is silent, which
is most of a long sound most of the time, so what it says is the same and it says it up to
ten times sooner. A test that has no use for the echo says `reverb: { wet: 0 }`, and then it
costs nothing either. Those caveats are listed at the top of the file and repeated wherever a
test relies on them.
Measurement helpers: `renderPeak`, `renderRms`, `renderChannelRms`,
`largestDiscontinuity`, `largestEnvelopeStep`, `dominantFrequency`,
`spectrumOf`, `bandFraction`, `pannerGains`.

---

## Synthesis approach

### Fire
| Layer | Method |
| --- | --- |
| Roar | Looping **pink** noise → resonant low-pass. Pink, not white, because moving air is 1/f. |
| Hiss | Looping **white** noise → high-pass. Steam and wood gas escaping. |
| Rumble | Looping **brown** noise → low-pass at 55–145 Hz. What makes a fire feel *big*. |
| Embers | Sparse **velvet** noise → high band-pass. The coal bed working after the flames drop. |
| Crackles | Poisson-scheduled grains from the shared grain bank, band-passed, fast attack + exponential tail, randomly panned and pitched. ~9 % are a lower, duller, longer "pop" — a sap pocket letting go. |
| Wind | Not a layer: a sine LFO summed into the roar's **gain** *and* **cutoff** params. WebAudio adds connected signals to a param's automation value, so this coexists with the `setTargetAtTime` moves the state update makes. |

### The night
A campsite's file is the brief for all of this, and its `arrival.firstHeard` is the first line of
it. No two are alike, and one of them is next to nothing.

**The wind** is a band of pink noise, and more of it, and higher, the harder it blows. How hard
is taken against what is usual *here*, so an ordinary night on the fells and one in the wood are
both ordinary. What it goes through is most of what anybody hears of it: needles, grass, leaves
and heather are each a band of their own, taken from the sentence about it in the file, and where
it says there is nothing for wind to move, there is nothing. Where there is a note in something it
finds that once it blows hard enough. The gantry's is the same tube that `rail.ts` has. A line of
wind on its way over is heard as an edge, from where that is.

**The water** comes from where the water is. A creek is bubbles, thousands of them, each one a
small note going up, over a sheet of noise, from two places along it where it goes over something.
The sea is one wave and then another, from two places along the beach that do not wait for each
other. A lake laps one lap at a time and never quite in time, more often once the wind has got up.
All of it has a note, so that something upstream can change it.

**What sings** is somebody, somewhere. Each song is worked out once into a loop, stroke by stroke,
at the pitch of a warm night, and goes slower and lower on a cold one. Anything loud stops the lot
at the same moment, and then they come back one at a time.

**What is heard a long way off** is whatever the sentence in the file says, as it goes. How far
away it is, is in how it sounds, and never in how much of it is left: the air takes the top off,
and a place that gives anything back gives that back as well. Where each of them is, is worked out
in `scene/whence.ts` out of the words in the file, and two of them can be seen from there too.

### SM-01 (the signature kit)
Three techniques do most of the work:

* **Modal synthesis for solids.** A noise grain excites parallel high-Q
  band-passes. *Inharmonic* partial ratios (148/331/517/883/1291 Hz for the latch
  panel) read as struck steel; near-harmonic ratios read as wood.
* **Two-stage transients.** Heavy mechanisms travel before they arrive. The latch
  is a bright scrape, a ~70 ms gap, then a 92→52 Hz thunk plus the panel ring.
  That gap is most of what sells the mass.
* **Contact bounce.** Relay contacts chatter for a millisecond or two; three
  decaying micro-ticks is the difference between "relay" and "click".

| Sound | Approach |
| --- | --- |
| `latchClunk` | Scrape (band-pass swept 2.6 k→1.3 k) → gap → thunk + broadband impact + inharmonic steel ring. |
| `switchDetent` | 0.6 ms tick at 3.4 kHz + short plastic modal ping + a quieter return-spring click 21 ms later. |
| `leverThrow` | Four teeth going by, quicker as it comes down, then a knock at the bottom 0.12 s later, where the first relay goes. |
| `relayClick(i)` | Coil thump (62–210 Hz) then contact snap (0.9–5.2 kHz) with 0–3 bounces. Five characters differing in register, brightness, bounce count and decay. |
| `compressorStart` | Contactor click; harmonic stack glides from 42 % to running speed over 1.1 s under a broadband surge; settles into a hum with mains ripple at 2× line, casing rattle, and a permanent 0.063 Hz ±0.4 % pitch drift. |
| `compressorStop` | Contactor click, hum droops and dies over 0.75 s, then refrigerant equalising. |
| `fanRamp` | Looping pink noise → low-pass whose cutoff and level ramp, plus a faint triangle blade tone at `blades × rpm / 60`. |
| `refrigerantFlow` | Band-passed velvet noise with an LFO wandering the centre frequency, plus 3–6 descending resonant gurgles. |
| `frostCrackle` | Poisson ticks at 5–11 kHz, 0.3–9 ms long, very quiet; rate is superlinear in frost coverage. |
| `completionTone` | C5 → G4, sine + quiet triangle octave, soft attack, long decay, low-passed, with a relay click underneath. A machine dropping its contactor, not a reward. |
| `beep(kind)` | `confirm` / `deny` (two falling steps) / `nudge` / `tick`. Square or triangle, low-passed, 2 ms edges, peak ≤ 0.26. |
| `crtWhine(on)` | ~8.4 kHz sine + a quiet 2nd harmonic, gain 0.012, 0.13 Hz wobble. Deliberately an octave below a real 15.7 kHz flyback, which is inaudible to many adults and painful to the rest. |
| `doorOpen` | Gasket peel (band-pass swept 900→260 Hz) → seal thump → latch + insulated-panel ring → air inrush. |
| `doorShut` | Air squeezed out past the gasket → the weight of it → the panel. Nothing comes in. |
| `vaporRelease` | Valve crack, then a band-pass swept 3 k→700 Hz over 0.42 s, plus a low pressure component. |

### The radio
A receiver, not a radio sound effect. Five things arrive at the speaker and mix
the way they mix in a real set.

| Layer | Method |
| --- | --- |
| Hiss | Looping white noise through a high-pass and a low-pass whose cutoff *and* level both track the noise floor. A station arriving narrows the static as well as quieting it, which is most of what "coming in" sounds like. |
| Carrier whistle | The heterodyne between the incoming carrier and the local oscillator: a sine (plus a little second harmonic) whose frequency is proportional to how far off-centre the dial is, gliding rather than stepping. |
| Programme | A `ProgrammeVoice` per slot — the tuned station and the one bleeding under it — built once and crossfaded between sub-layers, never rebuilt. |
| Bleed | A second `ProgrammeVoice`, quieter, with fewer pad voices, no consonants and a much lower cutoff: it has been through the skirt of the filter twice. |
| Mains hum | 2× line ripple with the line fundamental and its harmonics under it, low-passed — and placed **after** the volume control, as it is in a real set, so turning the radio down does not turn the hum down. |

**Zero beat is the whole cue.** The beat note is `|Δf|`, so the frequency
mapping is a V: it falls to nothing exactly on the station and rises on either
side. Its level is `carrier × beat`, where `carrier = exp(−x²·0.3)` (how much of
a carrier is arriving) and `beat = 1 − exp(−x²·14)` (a zero-frequency beat is
silence by definition). The level therefore peaks a little off-station and dies
as you land on it — turn the knob, and if the whistle descends you are getting
closer. This is why you rock an analogue dial back and forth to find the bottom.
Let go of it close enough and it finds the bottom by itself (`HOLDS_ON` in
`packages/sim/src/radio.ts`), and the whistle is heard to run down to nothing.

Programme material is synthesised from `ProgrammeSegment.seed`, which the
simulation hands over expressly so the same broadcast is the same broadcast on
every device at that campsite. Nothing in a segment draws from the shared engine
RNG.

| Segment | Approach |
| --- | --- |
| `music-bed` | A seeded key, scale and four-chord progression. Sustained pad voices *glide* between chord tones (they are never restarted), through a low-pass at 1.3–2.9 kHz with a 0.63 Hz tape-wow LFO on their detune. A single held lead note every 6–22 s, rarer on a calmer bed. `intensity` sets chord length, brightness and how often the lead speaks. Built to be left on for twenty minutes. |
| `ident` | A three-to-five note sting plus a low chord and a tape swell, seeded from the **station**, not the airing — so it is the same jingle every time you find that station. |
| `spoken` | Formant synthesis: a glottal sawtooth through three band-passes gliding between real vowel targets at a syllable rate, with fricative bursts in front of some syllables and phrase-length pauses. It cannot form a word because there is nothing encoded — which is exactly right for a broadcast from too far away to make out. |
| `code` | Slow seeded tones in groups. Atmosphere only: the pitches carry nothing and nothing anywhere requires having heard one (spec §8). |
| `interference` | Band-passed noise with an LFO wandering the centre frequency, plus occasional bursts of something else beating against the carrier. |
| `silence` / `carrier` | Dead air and an unmodulated carrier: both nearly silent, both quieter than programme, and *different from each other* — a transmitter that is on but saying nothing is not the same sound as one that is off. |
| any of them that says what it `sounds` like | None of these. It is a score, out of `stations.ts`, and it is come in on where it is. Every station of a campsite's own says so. The others are for whoever the service sends. |

**It is as loud as a radio.** What comes out of `RadioKit` was set against itself and sounded
well, and beside the fire it was twenty-four decibels under everything else. `SET_IS_LOUD` in
`engine.ts` is what it goes up by on its way out, and the hiss and the whistle have come down by as
much as keeps them under whoever is there (`RADIO_HISS_PEAK`, `RADIO_WHISTLE_PEAK`).
`audio-stations.test.ts` asks it of the whole night from the seat.

Power and band changes are ramps, never switches, and the receiver's graph stays
alive across a power cycle (a stopped `OscillatorNode` can never be restarted,
and rebuilding the chain on every throw of the switch is one more chance to
click). Every continuous move in the file is a `setTargetAtTime`, which starts
from wherever the parameter genuinely is; reading `param.value` and ramping from
it is the classic way to introduce the click you were trying to avoid.

### Wildlife
Spatial first: the point of the system is an animal you can hear behind you and
cannot see. Everything goes through a `SpatialEmitter`.

What each of them says is written down in `creatures.ts` as lines, from what its own campsite's
file says of it: one that falls down the scale and slows as it goes, one flat croak, somebody
laughing quietly at the far end of a corridor. It used to be made out of the letters in its name,
so a barn owl whistled and a heron trilled. A good many of them are silent in their own files, and
those say nothing. The one at the fire tonight is off what the rest of its kind sound like by less
than a semitone, which is enough to know the fox by and never enough to be another animal.

What one sounds like going about is what it is going about *on*: claws on bark, a hoof on ballast,
a wing, or the floor there is here. A small one is heard from close to and a large one from a good
way off, an owl is never heard to fly at all, and nothing is heard under water. How often is a
Poisson process whose rate is its phase and how shy it is. Distance takes the top off
(`distanceCutoffHz`) and the panner does the level, so the two never fight. A raven that has been
listening to the machine does the machine.

**Being watched** is a low, quiet, slowly-rising presence at the watcher's
bearing: brown noise low-passed at 220 Hz, peak 0.014, four seconds of fade in
and out, no pitch and no transient, plus one small shift in the leaves every
twenty seconds or so. It is designed to be missed. Spec §2.1 forbids generic
horror and §2.2 forbids anything threatening, so this is deliberately *not* a
stinger, and the tests assert the level, the absence of any step, and that
nothing in it is bright.

### Foley
Sizzle is band-passed velvet noise (steam) plus Poisson bubble grains and a
low-passed brown "scorch" roar. One-shots use the same three `Synth`
primitives: `ignitionWhoosh` is a swell opening upward, `grahamSnap` is a modal
tick plus 5–9 scattered crumbs, `chocolateFracture` is a higher, cleaner, glassy
version with almost no crumble, `squish` sweeps a low band downward, footsteps
are a body thump plus a stochastic grain cluster whose density, brightness, Q and
decay come from `FOOTSTEP_SPECS`.

### Reverb
Each space is data (`ImpulseSpec`) rendered to a stereo IR: pre-delay silence,
a diffuse tail of damped, optionally sparse noise under an exponential envelope,
energy building linearly over the **mixing time** so early reflections are
audible as distinct events, then discrete reflections stamped on top with a
per-channel time jitter for width. The tail is made as loud as its gain says for
something that goes on (each ear divided by the root of its own energy), and each is
cached per space + sample rate + seed.

They used to be as high as the gain at their loudest sample. Whatever goes on is the sum
of all of the tail, so the longer that was the louder it came back: the fire at the three
canyons ten decibels louder than the fire.

What is a long way off goes round the place before it gets here. So it is sent in
separately, and by more (`ReverbCharacter.afar`): an owl rings, and a fire at somebody's
feet hardly does. What comes back *whole*, a moment later, is not this. That is `Echoes`,
in `calling.ts`.

---

## Simulation state → audio parameters

### `FireAudioState` (all 0..1, clamped; NaN/Infinity collapse to the minimum)

| Input | Drives |
| --- | --- |
| `intensity` | Roar gain (`0.52·smoothstep(0.02, 0.65, i)`) and cutoff (150→1700 Hz, log); hiss gain and cutoff (1.6→5.2 kHz); the upper half of rumble via `smoothstep(0.25, 0.8, i)`; crackle rate ×`(0.25+0.75i)` and peak; roar Q 0.6→1.5. |
| `emberHeat` | Ember fizz gain `0.14·e·(1−0.55i)` — loudest when flames are *low* — and centre 1.8→3.6 kHz; crackle brightness and centre frequency. |
| `fuelLoad` | Rumble gain and cutoff (55→145 Hz); hiss volatiles `(0.35+0.65f)`; crackle peak. |
| `windSpeed` | ×1.25 boost on roar gain and hiss; +15 % on roar cutoff; crackle rate ×`(1+0.45w)`; flutter LFO depth (∝ roar gain) and rate 0.22→2.8 Hz; cutoff modulation depth. |
| `crackleRate` | Poisson λ base, 0.4→24 events/s, capped at `MAX_CRACKLE_RATE` (40). |

A dead fire (`intensity = emberHeat = 0`) produces **exactly zero** crackles —
silence is information too.

### The night

| Input | Drives |
| --- | --- |
| The wind where they are standing, over what is usual here | Wind level, to the power 1.7 and never more than five times what it is on an ordinary night; band centre ×0.7→1.9; everything it moves; and each note in anything, between the two speeds in the profile. |
| `weather.line` | The edge of it: how far off (`frontLevel`) and from which way. |
| Where the listener is | How near the water is, and to which part of a creek; which of the crickets is close. |
| `water.chop` | How often a lake laps, and how much there is on a sheet of water. |
| `temperatureC` | How fast and how high they sing. None at all below 1 °C and all of them by 7 °C. |
| `dark`, and how long since sunset | Who is out: a mosquito for an hour, brine flies until it is dark, cicadas all day as well. |
| `wetness` | Rain sends most of them in. |
| `loud` (a shout, a clap, a whistle, something that howled, a camera, somebody getting up off the log) | Above 0.2 they all stop, and come back one at a time over the next fifteen seconds. |

### `SizzleState`

| Input | Drives |
| --- | --- |
| `heat` × `moisture` | Hiss gain (needs both) and bubble pop rate (0→16/s). |
| `moisture` | Hiss centre 2.2→6.2 kHz and Q 0.6→2.6 as it dries; caramel crackle needs it *low*. |
| `browning` | Caramel pop rate (0→7/s) and pop centre 1.6→5.2 kHz. |
| `scorch` | Low roar `0.22·scorch^1.5` — only near ignition. |

### `RadioAudioState`

| Input | Drives |
| --- | --- |
| `hiss` | Hiss gain `0.06 · bandLevel · hiss^1.15`, low-pass cutoff (28 %→100 % of the band's ceiling) and high-pass together — level *and* bandwidth. |
| `detune` / `halfWidth` | `x = |detune| / halfWidth`. Whistle frequency `x · whistleSpan` (900 Hz per half-width on FM, 1250 on AM, 1500 on shortwave), capped at 4.6 kHz; whistle gain `0.05 · exp(−x²·0.3) · (1 − exp(−x²·14))`. |
| `clarity` | Programme gain `0.34 · clarity^0.75`, and opens the receiver's audio stage from 42 % to 100 % of the band's cutoff. |
| `bleed` | Bleed gain `0.34 · 0.42 · bleed^1.3 · (1 − 0.45·clarity)` and its cutoff, 700→1900 Hz. |
| `hum` | `0.055 · bandHumLevel · hum^1.1`, applied after the volume control. |
| `volume` | The diegetic knob. Scales hiss, whistle and both programme voices; never the hum. |
| `band` | `BAND_CHARACTERS`: audio bandwidth, hiss colour and level, whistle span, hum level. |

### `WildlifeAnimalAudio`

| Input | Drives |
| --- | --- |
| `speciesId` | All of what it says, and how heavy it is (`creatures.ts`). |
| `shyness` | ×1→×0.45 on how often it disturbs anything. Shy animals place their feet carefully. |
| `curiosity` | Call rate ×0.6→×1.4. |
| `id` (individual) | ±4.5 % in pitch and a little in length. |
| `phase` | Rate of moving (`PHASE_MOVEMENT_RATE`: 3.2/s fleeing → 0.12/s watching → 0 absent) and of calling (`PHASE_CALL_RATE`). A watching animal is nearly silent, because stillness is the mechanic. |
| `on`, `moving` | What it is heard on, and whether it is on its way or only shifting its feet. |
| `distanceM` | Air and undergrowth take the top off (`distanceCutoffHz`); beyond 26 m there is nothing to hear over the fire, and for something small a good deal less than that. Level is the panner's job. |

### Machine
`fanRamp(speed)` → level `0.34·s^1.15`, cutoff 260→5200 Hz (log), blade tone
`s·1450/60·7` Hz, blade level `0.055·s²`.
`frostCrackle(i)` → `0.35 + 13·i^1.6` ticks/s, capped at 18.

---

## Accessibility

* **Every bus is independently adjustable**, with human-readable descriptions in
  `BUS_DESCRIPTIONS` for the settings UI, plus a master fader and a global mute.
  Volumes survive being set before audio exists and are serialisable via
  `snapshot()`/`restore()`.
* **`setReducedAudioIntensity(true)`** tames sudden loud transients rather than
  simply turning things down: peaks are scaled ×0.55, attacks are stretched ×3.5,
  a hard ceiling of 0.4 applies to every one-shot, and the safety limiter drops
  from −6 dB/12:1 to −16 dB/20:1. It is applied inside the `Synth` primitives, so
  no call site can forget it.
* **Nothing depends on hearing.** The engine is a redundant channel: it never
  carries information that is not also available visually, and every mapping is
  a pure function the UI can read (`mapFireState`, `windLevel`,
  `fanCurve`, `frostTickRate`, `mapRadioState`, `movementRate`)
  to drive an equivalent visual or haptic cue. Whatever is heard from a long way off
  has a caption that is its own label, a few words in one pair of brackets, and the two
  that are felt before they are heard are felt (`FELT_MS`). The dial and the animals also produce **subtitle lines**:
  `AudioBridge.update` returns an `AudioCue` whenever a station identifies
  itself, a segment changes, or something appears out of the dark and has been heard to. The copy is
  `describeReception` and `describeSighting` from the simulation, never a
  parallel vocabulary invented in the audio layer, and the caller decides
  whether the player has subtitles switched on. When
  WebAudio is unavailable, `resume()` returns `false`, every method becomes a
  no-op, and the game is unaffected.

---

## Performance

* **The per-frame path allocates nothing.** `setState`/`setWind`/
  `setSizzleState` write into pre-built parameter objects and call
  `setTargetAtTime`. There is a regression test asserting that 200 `setFireState`
  calls create zero nodes.
* **Voices are pooled.** `GrainVoicePool` reuses gain/filter/panner chains and
  steals the oldest voice under extreme density. `ObjectPool` provides the same
  for plain objects. WebAudio forces one allocation per one-shot
  (`AudioBufferSourceNode`/`OscillatorNode` are single-use by spec) and those are
  thrown away immediately; no `onended` closures are attached in hot paths.
* **Buffers are shared.** `NoiseBank` builds each looping texture and each grain
  once and hands the same `AudioBuffer` to every layer. `ImpulseCache` memoises
  generated IRs per space + sample rate + seed.
* **Scheduling is look-ahead, not per-frame.** `PoissonScheduler` writes event
  times into a caller-owned `Float64Array` (bounded — surplus events are dropped
  and counted), and `LookaheadWindow` collapses long gaps so a backgrounded tab
  never dumps a backlog on return.
* **Determinism.** All randomness comes from a seeded `mulberry32` stream, so a
  campsite sounds identical on every client and tests can assert exact schedules.

---

## Tests

```
npx vitest run apps/web/test/audio.test.ts           # pure maths + scheduling
npx vitest run apps/web/test/audio-offline.test.ts   # the renderer's own proof
npx vitest run apps/web/test/ambience.test.ts        # what the wind makes of each campsite's file
npx vitest run apps/web/test/audio-night.test.ts     # wind, water and whatever sings
npx vitest run apps/web/test/audio-far.test.ts       # everything from a long way off
npx vitest run apps/web/test/whence.test.ts          # where that is, and what can be seen of it
npx vitest run apps/web/test/audio-animals.test.ts apps/web/test/audio-wildlife.test.ts
npx vitest run apps/web/test/audio-world.test.ts     # the bridge, and the whole mix
npx vitest run apps/web/test/audio-echo.test.ts      # what each campsite hands back
npx vitest run apps/web/test/audio-stations.test.ts  # every part of every station, through the set
npx vitest run apps/web/test/audio-talk.test.ts apps/web/test/audio-records.test.ts apps/web/test/audio-signals.test.ts
```

and one for each of the kits (`audio-calling`, `audio-rail`, `audio-soak`, …).

`audio.test.ts` covers the pure maths and the scheduling through
`FakeAudioContext`. The rest assert on **rendered samples** instead,
via `offline.ts`: the whistle's pitch really tracks the dial and really falls to
nothing on the station, hiss really dominates between stations, the same segment
seed really renders bit-identical samples twice, a call really lands on the
correct side of the stereo field, a foghorn really has two notes and an aircraft is
really behind its own light, nothing steps at power on/off or a band change,
and the whole mix really stays inside the headroom.
`audio-offline.test.ts` exists because a confident number from a broken
instrument is worse than no number: it drives the renderer with sines, ramps,
filters and noise whose answers are known in closed form, and proves that the
envelope-step measure can tell a cut from a fade where a sample-delta measure
provably cannot.

Two things about that renderer are worth knowing before you ask it anything. It renders the
graph as it stands at the *end*, so a node that has been unplugged by then was never there. And
the lowest of a loud sound's partials is not always the note anybody would sing: a dog's is
its mouth.

---

## Listening to it without ears

`npm run audio:soundscape` renders whole scenes through the real `AudioBridge`, at the real
campsites, and writes each of them as a WAV that anybody can play, with a picture of it and its
numbers, into `artifacts/audio/`. There is a night for each campsite, by a low fire, with one of
its far-off sounds in it; and one scene for each of the fifty-four, which are only made when they
are asked for:

```
npm run audio:soundscape -- --only night-cicada_bottoms,far-foghorn
```

`npm run audio:record` takes the same things down from the game itself in a browser, and it
takes as long as they last. [`tools/README.md`](../../../../tools/README.md) has both. A browser
test can do the same: `putAnEarTo(page)` in `e2e/ear.ts` writes down what comes out of the page.

The first of them also measures each bus by itself, because a sound that is made and never
reaches the output looks just like one nobody wrote. That is how it was found out that footsteps
were never played, that the slider for pages and buttons moved nothing, and that there was no
rain. All three have been put right since, and so have the two largest, which it could not find.
It had never been stood at a real campsite: fifty-two of the fifty-four things that these
campsites say can be heard a long way off were a caption, and made no sound at all. And it took
the echo for silence, and said so under every number, so nobody knew that at three campsites the
echo was most of what there was to hear. What an instrument says it cannot do is where to look
next.
