/**
 * The Some More SM-01 transformation freezer (spec §3).
 *
 * A major branded artifact, treated as a plausible industrial object: late
 * 1990s refrigeration, early-Y2K technology, restrained functional
 * minimalism. Its colour is *functional* — amber while hot and processing,
 * icy blue during freezing and transformation. Never decorative.
 *
 * The machine is explicitly Some More technology and is not a mystery
 * (spec §3.5). Every campsite's unit is serialized, worn, and quirky in its
 * own deterministic way, which is how a player recognises *their* machine.
 */

import { createFrost, stepFrost, type FrostWays, type Frosted } from './frost.js';
import { approach, clamp, clamp01, lerp, smoothstep } from './math.js';
import { Rng, hashString, mixSeeds, valueNoise1D } from './rng.js';

/** The twelve stages of the signature ritual, in order. */
export type MachineStage =
  | 'idle'
  | 'loaded'
  | 'door-closing'
  | 'door-closed'
  | 'latched'
  | 'armed'
  | 'processing'
  | 'freezing'
  | 'transforming'
  | 'complete'
  | 'unlatched'
  | 'opening'
  | 'revealed'
  | 'fault';

/** What the operator can do. Every one maps to a physical control. */
export type MachineAction =
  | { type: 'load' }
  | { type: 'close-door' }
  | { type: 'engage-latch' }
  | { type: 'set-program'; program: MachineProgram }
  | { type: 'confirm' }
  | { type: 'pull-lever' }
  | { type: 'release-latch' }
  | { type: 'open-door' }
  | { type: 'take-sandwich' }
  | { type: 'reset' };

/** The dial. Affects the run, never gates it. */
export type MachineProgram = 'standard' | 'soft-set' | 'deep-freeze';

export interface ProgramProfile {
  readonly id: MachineProgram;
  readonly label: string;
  /** Seconds of amber processing. */
  readonly processSeconds: number;
  /** Seconds of blue freezing. */
  readonly freezeSeconds: number;
  /** Seconds of the transformation proper. */
  readonly transformSeconds: number;
  /** How much frost develops, 0..1. */
  readonly frostTarget: number;
  /** Effect on the finished ice cream's firmness, 0..1. */
  readonly firmness: number;
}

export const PROGRAMS: Record<MachineProgram, ProgramProfile> = {
  'soft-set': {
    id: 'soft-set',
    label: 'SOFT SET',
    processSeconds: 11,
    freezeSeconds: 15,
    transformSeconds: 10,
    frostTarget: 0.45,
    firmness: 0.32,
  },
  standard: {
    id: 'standard',
    label: 'STANDARD',
    processSeconds: 14,
    freezeSeconds: 22,
    transformSeconds: 14,
    frostTarget: 0.7,
    firmness: 0.6,
  },
  'deep-freeze': {
    id: 'deep-freeze',
    label: 'DEEP FREEZE',
    processSeconds: 16,
    freezeSeconds: 32,
    transformSeconds: 18,
    frostTarget: 1,
    firmness: 0.88,
  },
};

/** A quirk is flavour and recognition, never a difficulty tax (spec §3.3). */
export interface MachineQuirk {
  readonly id: string;
  readonly label: string;
  /** A short line the service panel prints about it. */
  readonly note: string;
}

export const QUIRK_POOL: readonly MachineQuirk[] = [
  { id: 'double-relay', label: 'Relay 2 double-clicks', note: 'R2 contact chatter — within tolerance.' },
  { id: 'rough-fan', label: 'Condenser fan ramps rough', note: 'Fan bearing noted noisy at start-up.' },
  { id: 'flicker-segment', label: 'Display segment flickers', note: 'VFD segment 4C intermittent.' },
  { id: 'sticky-door', label: 'Door needs a second push', note: 'Gasket compression high. Seal good.' },
  { id: 'slow-amber', label: 'Amber lamp warms slowly', note: 'Indicator lamp aged. Function normal.' },
  { id: 'loud-compressor', label: 'Compressor starts loud', note: 'Start capacitor within spec.' },
  { id: 'early-frost', label: 'Frosts early on the left panel', note: 'Insulation settling, panel L.' },
  { id: 'long-hold', label: 'Holds the tone a beat too long', note: 'Completion tone timing +0.4s.' },
  { id: 'warm-latch', label: 'Latch runs warm', note: 'Solenoid heat normal for duty cycle.' },
  { id: 'proud-badge', label: 'Badge sits slightly proud', note: 'Cosmetic. Not scheduled.' },
];

export interface MaintenanceEntry {
  readonly date: string;
  readonly code: string;
  readonly note: string;
}

/** Everything that makes one physical unit distinct. Derived from a seed. */
export interface MachineIdentity {
  readonly serial: string;
  readonly model: 'SM-01';
  /** Year of manufacture in the fiction. */
  readonly built: number;
  /** 0..1 overall wear: scuffs, paint loss, decal fade. */
  readonly wear: number;
  /** 0..1 how faded the front decals are. */
  readonly decalFade: number;
  /** 0..1 how dented the enamel is. */
  readonly denting: number;
  readonly quirks: readonly MachineQuirk[];
  readonly stickers: readonly string[];
  readonly maintenance: readonly MaintenanceEntry[];
  /** Total sandwiches this unit has produced in the fiction. */
  readonly lifetimeRuns: number;
}

const STICKER_POOL = [
  'CAMPGROUND INSPECTION 08',
  'SERVICE — DO NOT PAINT',
  'DEPT. OF PARKS · CLEARED',
  'PROPERTY OF SOME MORE',
  'HANDLE COLD SURFACES WITH CARE',
  'LOT 14',
  'RETURN TO DEPOT IF FOUND',
  'TESTED · PASSED',
  'THIS UNIT RUNS QUIET',
  'NIGHT USE PERMITTED',
];

/**
 * Derives a unit's full identity from a campsite seed.
 *
 * Deterministic, so a player's machine is *their* machine on every device and
 * after every reinstall — which is the point of serialising it at all.
 */
/**
 * What the local unit tends to be like, from the campsite's own manifest.
 *
 * Recognition data, never difficulty (spec §3.3, §3.5). A campsite that says
 * the damp gets into the door gasket gets a unit whose door is more likely to
 * stick — it is not a harder machine, it is *that* machine, and coming back to
 * it and finding the same fault is the whole of what this is for.
 */
export interface MachineFlavourSpec {
  /** Quirk id → relative weight here. Anything unlisted still has a chance. */
  readonly quirkWeights?: Readonly<Record<string, number>>;
  /** The sticker or stamp this site's unit tends to carry. */
  readonly stickerHint?: string;
  /** One line about this site's unit. */
  readonly flavourNote?: string;
  /** How frost comes and goes on it in this site's air. */
  readonly frost?: FrostWays;
}

export function deriveMachineIdentity(
  campsiteSeed: number | string,
  environmentId: string,
  flavour: MachineFlavourSpec = {},
): MachineIdentity {
  const base = typeof campsiteSeed === 'string' ? hashString(campsiteSeed) : campsiteSeed;
  const rng = new Rng(mixSeeds(base, hashString(`sm01:${environmentId}`)));

  const built = rng.int(1997, 2003);
  const wear = clamp01(rng.range(0.12, 0.9));
  const lifetimeRuns = rng.int(180, 21000);

  // Serial: SM01-<year><letter>-<5 digits>-<check>
  const letters = 'ABCDEFGHJKLMNPRSTVWXZ';
  const letter = letters[rng.int(0, letters.length - 1)] ?? 'A';
  const digits = String(rng.int(10000, 99999));
  const checkChar = letters[(hashString(`${built}${letter}${digits}`) % letters.length + letters.length) % letters.length] ?? 'A';
  const serial = `SM01-${built}${letter}-${digits}-${checkChar}`;

  /*
   * One to three quirks, more likely on a worn unit, and biased by what this
   * campsite says its unit is like.
   *
   * The weights came with the catalogue and were ignored: every unit picked
   * uniformly from the pool, so the site whose manifest says damp gets into
   * the door gasket was no more likely to have a sticky door than a salt flat
   * was. Weighted picking without replacement, so an unlisted quirk is still
   * possible — a unit is a unit, not a template.
   */
  const weights = flavour.quirkWeights ?? {};
  const remaining = [...QUIRK_POOL];
  const quirkCount = wear > 0.66 ? rng.int(2, 3) : wear > 0.35 ? rng.int(1, 2) : rng.int(0, 1);
  const quirks: MachineQuirk[] = [];
  for (let i = 0; i < quirkCount && remaining.length > 0; i++) {
    const picked = rng.weightedPick(remaining, (quirk) => Math.max(0.25, weights[quirk.id] ?? 1));
    if (!picked) break;
    quirks.push(picked);
    remaining.splice(remaining.indexOf(picked), 1);
  }

  const stickerCount = rng.int(1, 4);
  const stickers = rng.shuffle([...STICKER_POOL]).slice(0, stickerCount);
  /*
   * And the sticker this site's units tend to carry.
   *
   * Put at the front because it is the one somebody would describe first, and
   * only when the campsite named one — a unit with no local sticker keeps the
   * ones the pool gave it.
   */
  if (flavour.stickerHint && !stickers.includes(flavour.stickerHint)) {
    stickers.unshift(flavour.stickerHint);
  }

  const maintenance: MaintenanceEntry[] = [];
  const entryCount = rng.int(2, 5);
  let year = built + rng.int(0, 2);
  for (let i = 0; i < entryCount; i++) {
    year += rng.int(1, 4);
    const month = rng.int(1, 12);
    const day = rng.int(1, 28);
    const codes = ['PM-01', 'PM-02', 'RPR-11', 'RPR-27', 'CAL-03', 'SEAL-08', 'FLD-04'];
    const notes = [
      'Routine service. Charge nominal.',
      'Door seal replaced.',
      'Condenser cleaned. Airflow restored.',
      'Thermostat recalibrated.',
      'Relay bank inspected.',
      'Transferred from depot.',
      'Field service call — no fault found.',
      'Lamp assembly replaced.',
    ];
    maintenance.push({
      date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      code: codes[rng.int(0, codes.length - 1)] ?? 'PM-01',
      note: notes[rng.int(0, notes.length - 1)] ?? 'Routine service.',
    });
  }

  return {
    serial,
    model: 'SM-01',
    built,
    wear,
    decalFade: clamp01(wear * rng.range(0.6, 1.1)),
    denting: clamp01(wear * rng.range(0.3, 0.9)),
    quirks,
    stickers,
    maintenance,
    lifetimeRuns,
  };
}

export interface MachineState {
  identity: MachineIdentity;
  stage: MachineStage;
  program: MachineProgram;
  /** Seconds elapsed in the current stage. */
  stageElapsed: number;
  /** Total run seconds since the lever was pulled. */
  runElapsed: number;
  /** 0..1 progress through the whole run. */
  progress: number;
  /** Door open angle, 0 = shut, 1 = fully open. */
  door: number;
  /** Latch travel, 0 = released, 1 = engaged. */
  latch: number;
  /** Lever throw, 0 = up, 1 = fully pulled. */
  lever: number;
  /** Amber indicator brightness, 0..1. */
  amber: number;
  /** Blue indicator brightness, 0..1. */
  blue: number;
  /** How frosted it is in there, 0..1, which is how frosted what comes out is. */
  frost: number;
  /** The frost on the outside of it, which is what somebody has to look at meanwhile. */
  readonly outside: Frosted;
  /** Interior chamber temperature, °C. */
  chamberTempC: number;
  /** Compressor running state, 0..1 (ramps). */
  compressor: number;
  /** Fan speed, 0..1. */
  fan: number;
  /** Cold vapour spilling out, 0..1. */
  vapour: number;
  /** Whether a s'more is inside. */
  loaded: boolean;
  /** Whether a finished sandwich is on the tray. */
  hasSandwich: boolean;
  /**
   * Whether the door stands open while there is nothing going on inside.
   *
   * It is how a unit on its own is left, ready for whatever comes. The one at a
   * campsite is shut until something is on its way to it or somebody opens it
   * to have a look, and then stays the way they leave it: see `operateMachine`.
   */
  ajar: boolean;
  /**
   * One-shot events, consumed by audio and captions: what it has done of its own
   * accord on this step, and what hands have done to it since the one before.
   */
  events: MachineEvent[];
  /** How many of those have been there for a whole step, so everybody has had them. */
  heard: number;
  /** Confirmed program selection — the machine will not run unconfirmed. */
  confirmed: boolean;
  /** Rolling counter for frost crackle scheduling. */
  crackleAccumulator: number;
  /** This unit's own seed, so its frost sounds like *its* frost. */
  readonly seed: number;
  /** Chamber temperature on the previous step, for the contraction ticking. */
  previousChamberTempC: number;
  /** Frost coverage on the previous step, for the growth ticking. */
  previousFrost: number;
}

export type MachineEvent =
  | 'latch-clunk'
  | 'latch-release'
  | 'switch-detent'
  | 'relay-1'
  | 'relay-2'
  | 'relay-3'
  | 'thermostat-click'
  | 'pressure-equalise'
  | 'compressor-start'
  | 'compressor-stop'
  | 'fan-ramp'
  | 'refrigerant-flow'
  | 'frost-crackle'
  | 'stage-amber'
  | 'stage-blue'
  | 'completion-tone'
  | 'door-seal'
  | 'door-open'
  | 'vapour-release'
  | 'beep-confirm'
  | 'beep-reject'
  | 'lever-throw';

/** How warm it is in there with nothing going on. */
const RESTING_C = 12;

export function createMachine(
  campsiteSeed: number | string,
  environmentId: string,
  flavour: MachineFlavourSpec = {},
): MachineState {
  const seedValue =
    typeof campsiteSeed === 'string' ? hashString(campsiteSeed) : campsiteSeed >>> 0;
  return {
    identity: deriveMachineIdentity(campsiteSeed, environmentId, flavour),
    stage: 'idle',
    program: 'standard',
    stageElapsed: 0,
    runElapsed: 0,
    progress: 0,
    door: 0,
    latch: 0,
    lever: 0,
    amber: 0,
    blue: 0,
    frost: 0,
    outside: createFrost(flavour.frost),
    chamberTempC: RESTING_C,
    compressor: 0,
    fan: 0,
    vapour: 0,
    loaded: false,
    hasSandwich: false,
    ajar: true,
    events: [],
    heard: 0,
    confirmed: false,
    crackleAccumulator: 0,
    seed: seedValue,
    previousChamberTempC: 4,
    previousFrost: 0,
  };
}

function emit(machine: MachineState, event: MachineEvent): void {
  machine.events.push(event);
}

function setStage(machine: MachineState, stage: MachineStage): void {
  if (machine.stage === stage) return;
  machine.stage = stage;
  machine.stageElapsed = 0;
}

/** Whether an action is legal right now. Used to gate controls, not to scold. */
export function canPerform(machine: MachineState, action: MachineAction['type']): boolean {
  switch (action) {
    case 'load':
      return machine.stage === 'idle' && !machine.loaded && machine.door > 0.6;
    case 'close-door':
      return machine.door > 0.05 && (machine.stage === 'idle' || machine.stage === 'loaded' || machine.stage === 'revealed');
    case 'engage-latch':
      return machine.stage === 'door-closed' && machine.latch < 0.99;
    case 'set-program':
      return machine.stage === 'latched' || machine.stage === 'armed';
    case 'confirm':
      return machine.stage === 'latched' || machine.stage === 'armed';
    case 'pull-lever':
      return machine.stage === 'armed' && machine.confirmed && machine.loaded;
    case 'release-latch':
      return machine.stage === 'complete';
    case 'open-door':
      return machine.stage === 'unlatched' || machine.stage === 'idle' || machine.stage === 'revealed';
    case 'take-sandwich':
      return machine.stage === 'revealed' && machine.hasSandwich;
    case 'reset':
      return true;
    default:
      return false;
  }
}

/**
 * Applies an operator action.
 *
 * Returns true when it was accepted. A rejected action gives a small reject
 * beep rather than an error message — the machine communicates like an
 * appliance, not like software.
 */
export function performAction(machine: MachineState, action: MachineAction): boolean {
  if (!canPerform(machine, action.type)) {
    if (action.type !== 'reset') emit(machine, 'beep-reject');
    return false;
  }

  switch (action.type) {
    case 'load':
      machine.loaded = true;
      setStage(machine, 'loaded');
      return true;
    case 'close-door':
      setStage(machine, 'door-closing');
      return true;
    case 'engage-latch':
      machine.latch = 1;
      emit(machine, 'latch-clunk');
      setStage(machine, 'latched');
      return true;
    case 'set-program':
      machine.program = action.program;
      machine.confirmed = false;
      emit(machine, 'switch-detent');
      setStage(machine, 'latched');
      return true;
    case 'confirm':
      machine.confirmed = true;
      emit(machine, 'beep-confirm');
      setStage(machine, 'armed');
      return true;
    case 'pull-lever':
      machine.lever = 1;
      emit(machine, 'lever-throw');
      emit(machine, 'relay-1');
      setStage(machine, 'processing');
      machine.runElapsed = 0;
      return true;
    case 'release-latch':
      machine.latch = 0;
      emit(machine, 'latch-release');
      setStage(machine, 'unlatched');
      return true;
    case 'open-door':
      // With nothing in it there is nothing to reveal, and no cold to spill out.
      if (machine.stage === 'idle') machine.ajar = true;
      else setStage(machine, 'opening');
      emit(machine, 'door-open');
      return true;
    case 'take-sandwich':
      machine.hasSandwich = false;
      machine.loaded = false;
      setStage(machine, 'idle');
      machine.lever = 0;
      machine.confirmed = false;
      machine.runElapsed = 0;
      machine.progress = 0;
      return true;
    case 'reset':
      machine.stage = 'idle';
      machine.stageElapsed = 0;
      machine.runElapsed = 0;
      machine.progress = 0;
      machine.lever = 0;
      machine.latch = 0;
      machine.confirmed = false;
      machine.loaded = false;
      machine.hasSandwich = false;
      return true;
    default:
      return false;
  }
}

/** Total run duration for the selected program. */
export function runDuration(program: MachineProgram): number {
  const p = PROGRAMS[program];
  return p.processSeconds + p.freezeSeconds + p.transformSeconds;
}

/** How long after the lever comes down the motor pulls in, and the fan after it. */
const COMPRESSOR_AT_S = 1.4;
const FAN_AT_S = 2.1;

/** Below this a light is out, a fan has stopped and a door has got to where it was going. */
const SETTLED = 0.002;

/**
 * Whether there is nothing in it on its way to anywhere: empty, dark, quiet,
 * thawed, and its door shut or standing open.
 */
export function isAtRest(machine: MachineState): boolean {
  return (
    machine.stage === 'idle' &&
    Math.abs(machine.door - doorTargetFor(machine)) < SETTLED &&
    Math.max(machine.amber, machine.blue, machine.frost, machine.compressor, machine.fan, machine.vapour) < SETTLED
  );
}

/**
 * Lets go of what has been heard, and keeps what has not.
 *
 * It all went at the start of a step, and what a hand does to the machine it
 * does between two of them. So the latch, the lever, the switch, both beeps and
 * the door were gone before there was anybody to hear them: every sound the
 * SM-01 makes for being touched was made, and tested, and never once played.
 */
function forget(machine: MachineState): void {
  const { events } = machine;
  const left = Math.max(0, events.length - machine.heard);
  if (left > 0) events.copyWithin(0, machine.heard);
  events.length = left;
}

/**
 * Advances the machine one fixed timestep.
 *
 * Quirks are applied here as small timing and behaviour offsets — audible and
 * visible, never punishing.
 */
export function stepMachine(machine: MachineState, dt: number, outsideC = RESTING_C): void {
  forget(machine);
  if (!isAtRest(machine)) run(machine, dt);
  // On the outside there may be some left long after the rest of it has come to a stop.
  const { processSeconds, freezeSeconds, frostTarget } = PROGRAMS[machine.program];
  const { stage, stageElapsed } = machine;
  stepFrost(
    machine.outside,
    {
      into:
        stage === 'processing' ? (stageElapsed - processSeconds) / freezeSeconds
        : stage === 'freezing' ? stageElapsed / freezeSeconds
        : stage === 'transforming' ? 1 + stageElapsed / freezeSeconds
        : null,
      freezeSeconds,
      most: frostTarget,
      shut: stage === 'freezing' || stage === 'transforming' || stage === 'complete' || stage === 'unlatched',
      outsideC,
    },
    dt,
  );
  machine.heard = machine.events.length;
}

function run(machine: MachineState, dt: number): void {
  machine.stageElapsed += dt;

  const profile = PROGRAMS[machine.program];
  const hasQuirk = (id: string) => machine.identity.quirks.some((q) => q.id === id);

  machine.previousChamberTempC = machine.chamberTempC;
  machine.previousFrost = machine.frost;

  // Door animation.
  const doorTarget = doorTargetFor(machine);
  const doorSpeed = hasQuirk('sticky-door') && machine.stage === 'door-closing' ? 0.9 : 1.6;
  const previousDoor = machine.door;
  machine.door = approach(machine.door, doorTarget, doorSpeed, dt);
  // A heavy door with a gasket does not ease asymptotically shut — it reaches
  // the seal and thunks the last of the way closed. Snapping here also keeps
  // the close from taking forever, since an exponential approach never
  // actually arrives.
  if (machine.stage === 'door-closing' && previousDoor > 0.06 && machine.door <= 0.06) {
    machine.door = 0;
    emit(machine, 'door-seal');
    // An empty machine that has simply been shut is a closed freezer with
    // nothing in it, not one waiting to be latched.
    //
    // Sending it to `door-closed` regardless wedged it permanently: from there
    // the only legal action was the latch, the latch led to a lever that
    // refuses to run empty, and nothing in the product ever calls `reset`. So a
    // player who opened the SM-01 to look inside — an entirely reasonable thing
    // to do with the machine at the centre of the whole fantasy, and something
    // §3.5 actively invites, since it is *not* a mystery — and then closed it
    // again could never use it for the rest of the session.
    //
    // `idle` is where an untouched machine already lives, and its door eases
    // back open from there if that is how it is left (`ajar`).
    //
    // And shut on one that is finished, it only wants opening again. There is
    // nothing to be had from freezing it twice.
    setStage(machine, machine.hasSandwich ? 'unlatched' : machine.loaded ? 'door-closed' : 'idle');
  }
  if (machine.stage === 'opening' && machine.door > 0.92) {
    setStage(machine, 'revealed');
    emit(machine, 'vapour-release');
    machine.vapour = 1;
  }

  switch (machine.stage) {
    case 'processing': {
      machine.runElapsed += dt;
      // Amber: the s'more is still warm and the machine is working on it.
      const ambeRate = hasQuirk('slow-amber') ? 1.1 : 3.2;
      machine.amber = approach(machine.amber, 1, ambeRate, dt);
      machine.blue = approach(machine.blue, 0, 4, dt);
      if (machine.stageElapsed < dt * 2) emit(machine, 'stage-amber');
      // Relays and compressor engage in a believable order.
      scheduleOnce(machine, 'relay-2', 0.6);
      scheduleOnce(machine, 'compressor-start', COMPRESSOR_AT_S);
      scheduleOnce(machine, 'fan-ramp', FAN_AT_S);
      if (hasQuirk('double-relay')) scheduleOnce(machine, 'relay-2', 0.72);
      /*
       * The rest of the amber phase used to be silent.
       *
       * Measured: after the fan ramped at 2.1s, a standard run said nothing at
       * all until the changeover at 14s — an 11.9-second hole, a quarter of the
       * whole run, sitting exactly where anticipation is highest, right after
       * the lever comes down. That is the loading-bar failure the spec warns
       * about in §3.4, and no test could have caught it because nothing was
       * wrong: the machine simply had nothing to say.
       *
       * It has plenty to say. Pulling a hot s'more down to freezing is the
       * hardest work this machine does, and real refrigeration narrates a
       * pull-down: a stage thermostat satisfies and clicks out, liquid
       * refrigerant reaches the evaporator as head pressure builds, the
       * condenser fan steps up as the heat load peaks, and the system bleeds
       * down just before changeover.
       *
       * Scheduled as fractions so the beats scale with the program rather than
       * bunching at the front of a long one.
       */
      scheduleOnce(machine, 'thermostat-click', profile.processSeconds * 0.3);
      scheduleOnce(machine, 'refrigerant-flow', profile.processSeconds * 0.5);
      scheduleOnce(machine, 'fan-ramp', profile.processSeconds * 0.7);
      scheduleOnce(machine, 'pressure-equalise', profile.processSeconds * 0.88);
      // Each when it is said to, and not all of it with the lever: the motor could be heard
      // for a second and more before the line that says that it has started.
      if (machine.stageElapsed >= COMPRESSOR_AT_S) {
        machine.compressor = approach(machine.compressor, 1, hasQuirk('loud-compressor') ? 0.8 : 1.2, dt);
      }
      if (machine.stageElapsed >= FAN_AT_S) {
        machine.fan = approach(machine.fan, hasQuirk('rough-fan') ? 0.82 : 0.9, 0.7, dt);
      }
      machine.chamberTempC = approach(machine.chamberTempC, -4, 0.16, dt);
      if (machine.stageElapsed >= profile.processSeconds) {
        setStage(machine, 'freezing');
        emit(machine, 'relay-3');
        emit(machine, 'stage-blue');
      }
      break;
    }
    case 'freezing': {
      machine.runElapsed += dt;
      // The moment the transformation becomes real: amber gives way to blue.
      machine.amber = approach(machine.amber, 0.06, 1.4, dt);
      machine.blue = approach(machine.blue, 1, 1.1, dt);
      machine.compressor = approach(machine.compressor, 1, 1.5, dt);
      machine.fan = approach(machine.fan, 1, 1.2, dt);
      machine.chamberTempC = approach(machine.chamberTempC, -26, 0.2, dt);
      scheduleOnce(machine, 'refrigerant-flow', 2.4);
      const frostRate = hasQuirk('early-frost') ? 0.16 : 0.11;
      // Never past the program's target: frost that overshoots here would
      // visibly *retreat* during the transformation, which reads as the
      // machine losing its grip at exactly the wrong moment.
      machine.frost = Math.min(profile.frostTarget, machine.frost + frostRate * dt);
      stepFrostCrackle(machine, dt);

      if (machine.stageElapsed >= profile.freezeSeconds) setStage(machine, 'transforming');
      break;
    }
    case 'transforming': {
      machine.runElapsed += dt;
      machine.blue = approach(machine.blue, 1, 2, dt);
      machine.chamberTempC = approach(machine.chamberTempC, -32, 0.25, dt);
      // Frost only ever grows during a run.
      machine.frost = Math.max(machine.frost, clamp01(approach(machine.frost, profile.frostTarget, 0.35, dt)));
      stepFrostCrackle(machine, dt);
      if (machine.stageElapsed >= profile.transformSeconds) {
        setStage(machine, 'complete');
        machine.hasSandwich = true;
        emit(machine, 'completion-tone');
        emit(machine, 'compressor-stop');
      }
      break;
    }
    case 'complete': {
      machine.compressor = approach(machine.compressor, 0, 0.9, dt);
      machine.fan = approach(machine.fan, 0.12, 0.8, dt);
      machine.blue = approach(machine.blue, 0.7, 1, dt);
      stepFrostCrackle(machine, dt);
      break;
    }
    case 'unlatched':
    case 'opening':
    case 'revealed': {
      machine.compressor = approach(machine.compressor, 0, 1.4, dt);
      machine.fan = approach(machine.fan, 0, 1.2, dt);
      machine.blue = approach(machine.blue, 0.35, 0.8, dt);
      // Frost sublimates slowly once the door is open.
      machine.frost = approach(machine.frost, machine.frost * 0.75, 0.12, dt);
      machine.vapour = approach(machine.vapour, 0, 0.5, dt);
      machine.chamberTempC = approach(machine.chamberTempC, 4, 0.05, dt);
      break;
    }
    default: {
      machine.amber = approach(machine.amber, 0, 2, dt);
      machine.blue = approach(machine.blue, 0, 2, dt);
      machine.compressor = approach(machine.compressor, 0, 2, dt);
      machine.fan = approach(machine.fan, 0, 2, dt);
      machine.frost = approach(machine.frost, 0, 0.05, dt);
      machine.vapour = approach(machine.vapour, 0, 1.2, dt);
      // Back to what it is outside, for the next one to be pulled down from.
      machine.chamberTempC = approach(machine.chamberTempC, RESTING_C, 0.05, dt);
      break;
    }
  }

  const total = runDuration(machine.program);
  machine.progress = clamp01(machine.runElapsed / total);
}

function doorTargetFor({ stage, ajar }: MachineState): number {
  switch (stage) {
    case 'idle':
      return ajar ? 1 : 0;
    case 'loaded':
      return 1;
    case 'door-closing':
      return 0;
    case 'opening':
    case 'revealed':
      return 1;
    default:
      return 0;
  }
}

/** Emits an event exactly once, when the stage clock passes a threshold. */
function scheduleOnce(machine: MachineState, event: MachineEvent, at: number): void {
  const dt = 1 / 60;
  if (machine.stageElapsed >= at && machine.stageElapsed - dt < at) emit(machine, event);
}

/**
 * Frost ticking.
 *
 * The first version ticked at a rate proportional to how much frost there was,
 * which measured out as **129 crackles in a standard run, metronomically even
 * at four a second for the entire back half**. That is not a rhythm; it is a
 * texture, and a texture that regular stops being a machine within about eight
 * seconds and becomes a loop.
 *
 * Frost does not do that. It nucleates: a patch finds a seed, ticks several
 * times in quick succession as it takes hold, and then there is nothing until
 * the next one. And the ticking is driven by *change* — frost forming, metal
 * contracting as it cools — so it is busiest early in the freeze and settles
 * as the chamber reaches temperature, which is also the dramatic shape you
 * want: the machine works hard, then holds.
 *
 * The clumping comes from value noise on the run clock rather than an RNG, so
 * it costs no state, stays deterministic, and is *this unit's* frost — two
 * players at the same campsite hear the same machine.
 */
function stepFrostCrackle(machine: MachineState, dt: number): void {
  if (dt <= 0) return;
  const growth = Math.max(0, machine.frost - machine.previousFrost) / dt;
  const cooling = Math.max(0, machine.previousChamberTempC - machine.chamberTempC) / dt;

  // Clumping: below the threshold the surface is quiet, above it a patch is
  // taking hold. Squaring the excess makes the bursts short and distinct
  // rather than a general wobble in the rate.
  const noise = valueNoise1D(machine.seed, machine.runElapsed * 0.9);
  const burst = noise > 0.45 ? ((noise - 0.45) / 0.55) ** 2 : 0;

  // The floor matters more than it looks. Measured with it at 0.18, the
  // transformation — the moment the s'more actually becomes ice cream — went
  // silent for eight seconds on a deep freeze, which is the worst possible
  // place in the run to have nothing to say. A little more thermal ticking
  // during the phase change is also the physically honest answer.
  const holding = machine.stage === 'transforming' ? 1.45 : 1;
  const rate = (growth * 26 + cooling * 1.1 + 0.34) * (0.4 + burst * 3.2) * holding;
  machine.crackleAccumulator += rate * dt;
  // Bounded: a long step must not fire a hundred crackles in one frame.
  let guard = 0;
  while (machine.crackleAccumulator >= 1 && guard++ < 4) {
    machine.crackleAccumulator -= 1;
    emit(machine, 'frost-crackle');
  }
  if (machine.crackleAccumulator > 2) machine.crackleAccumulator = 2;
}

/** Telemetry recorded for the sandwich's provenance. */
export interface MachineRunRecord {
  serial: string;
  program: MachineProgram;
  durationSeconds: number;
  peakFrost: number;
  minChamberTempC: number;
  quirkIds: string[];
  firmness: number;
}

export function recordRun(machine: MachineState): MachineRunRecord {
  return {
    serial: machine.identity.serial,
    program: machine.program,
    durationSeconds: machine.runElapsed,
    peakFrost: machine.frost,
    minChamberTempC: machine.chamberTempC,
    quirkIds: machine.identity.quirks.map((q) => q.id),
    firmness: PROGRAMS[machine.program].firmness,
  };
}

/** The service panel readout — a quiet piece of environmental storytelling. */
export function servicePanelLines(machine: MachineState): string[] {
  const id = machine.identity;
  const lines = [
    `SOME MORE  ·  MODEL ${id.model}`,
    `SERIAL ${id.serial}`,
    `BUILT ${id.built}`,
    `LIFETIME RUNS ${id.lifetimeRuns.toLocaleString('en-US')}`,
    '',
    'MAINTENANCE',
  ];
  for (const entry of id.maintenance) lines.push(`  ${entry.date}  ${entry.code}  ${entry.note}`);
  if (id.quirks.length > 0) {
    lines.push('', 'NOTED');
    for (const quirk of id.quirks) lines.push(`  ${quirk.note}`);
  }
  return lines;
}

/**
 * Indicator colour as linear RGB. Amber → blue is the machine's whole visual
 * language, so it is defined once, here, rather than in the renderer.
 */
export function indicatorColor(machine: MachineState): [number, number, number] {
  const amber: [number, number, number] = [1, 0.62, 0.16];
  const blue: [number, number, number] = [0.42, 0.78, 1];
  const t = clamp01(machine.blue / Math.max(0.0001, machine.blue + machine.amber));
  const intensity = clamp(Math.max(machine.amber, machine.blue), 0, 1);
  return [
    lerp(amber[0], blue[0], t) * intensity,
    lerp(amber[1], blue[1], t) * intensity,
    lerp(amber[2], blue[2], t) * intensity,
  ];
}

/** Text for the small VFD display, including a flickering-segment quirk. */
export function displayText(machine: MachineState): string {
  switch (machine.stage) {
    case 'idle':
      return machine.door > 0.5 ? 'OPEN' : 'READY';
    case 'loaded':
      return 'LOADED';
    case 'door-closing':
      return 'CLOSING';
    case 'door-closed':
      return 'LATCH';
    case 'latched':
      return PROGRAMS[machine.program].label;
    case 'armed':
      return 'ARMED';
    case 'processing':
      return `PROC ${formatCountdown(machine, PROGRAMS[machine.program].processSeconds)}`;
    case 'freezing':
      return `FRZ ${formatCountdown(machine, PROGRAMS[machine.program].freezeSeconds)}`;
    case 'transforming':
      return 'TRANSFORM';
    case 'complete':
      return 'DONE';
    case 'unlatched':
      return 'OPEN DOOR';
    case 'opening':
      return 'OPENING';
    case 'revealed':
      return 'TAKE';
    case 'fault':
      return 'SERVICE';
    default:
      return '';
  }
}

function formatCountdown(machine: MachineState, total: number): string {
  const remaining = Math.max(0, total - machine.stageElapsed);
  return String(Math.ceil(remaining)).padStart(2, '0');
}

/** Smoothed 0..1 signal for how "cold" the machine looks — drives frost shaders. */
export function coldness(machine: MachineState): number {
  return clamp01(smoothstep(10, -30, machine.chamberTempC) * 0.6 + machine.frost * 0.4);
}
