/**
 * `@somemore/sim` — the deterministic simulation core.
 *
 * Pure TypeScript: no DOM, no Three.js, no wall clock, no unseeded randomness
 * (ADR-0001). Renderers, audio and networking read from this package; nothing
 * here reads from them.
 */

export * from './types.js';
export * from './math.js';
export * from './rng.js';
export * from './time.js';
export * from './fire.js';
export * from './gathering.js';
export * from './landmarks.js';
export * from './curios.js';
export * from './hearth.js';
export * from './familiarity.js';
export * from './place.js';
export * from './heatfield.js';
export * from './roasting.js';
export * from './assembly.js';
export * from './frost.js';
export * from './machine.js';
export * from './sandwich.js';
export * from './weather.js';
export * from './storm.js';
export * from './astronomy.js';
export * from './indoors.js';
export * from './locomotion.js';
export * from './ways.js';
export * from './activity.js';
export * from './water.js';
export * from './skipping.js';
export * from './survey.js';
export * from './torch.js';
export * from './sitting.js';
export * from './stargazing.js';
export * from './fishing.js';
export * from './calling.js';
export * from './tidepools.js';
export * from './soak.js';
export * from './mothsheet.js';
export * from './shadowplay.js';
export * from './register.js';
export * from './listening.js';
export * from './whistle.js';
export * from './rail.js';
export * from './tonight.js';
export * from './variation.js';
export {
  HAUNTS_ANYWHERE,
  HOPS_MS,
  animalFooting,
  besideAtTheEdge,
  clearAt,
  dryBy,
  edgeOf,
  inItsMouth,
  inSight,
  noseDown,
  offShore,
  offTheWater,
  type Errand,
  type Goer,
  type Place,
  type Stretch,
  type Way,
  type WildlifeCountry,
  type WildlifeHaunt,
} from './haunts.js';
export { glow, showing, type Swarm } from './swarm.js';
export * from './wildlife.js';
export * from './gift.js';
export * from './radio.js';
export * from './radioPlace.js';
export * from './discovery.js';
export { MADE_OUT, type Happening, type HappeningSpec, type Later, type OnAir, type OnTheirRadio, type Onlooker } from './happening.js';
export * from './ritual.js';

// Significance is exported deliberately narrowly: the internal score must
// never reach a renderer or a UI (spec §6.4 — never expose a memory score).
export {
  createEvidence,
  decideTrace,
  createTrace,
  tracePresence,
  activeTraces,
  expiredTraces,
  describeReturn,
  type TraceKind,
  type SignificanceEvidence,
  type TraceDisposition,
  type TraceDecision,
  type Trace,
  type ReturnObservation,
} from './significance.js';
