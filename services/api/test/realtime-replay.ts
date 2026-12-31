/**
 * The client half of ADR-0006.
 *
 * The server replicates inputs and authority and nothing else, which is only
 * useful if a client can turn that stream back into a world. This is that
 * mapping — `InputIntent` → a call into `@somemore/sim` — plus a mirror that
 * advances a ritual tick by tick.
 *
 * It lives in the tests rather than in `packages/protocol` on purpose: the
 * contract package depends on nothing, and the simulation must not leak into
 * the wire format. The real client will have exactly this file.
 */

import {
  SIM_DT,
  beginRoasting,
  blowOutMarshmallow,
  createRitual,
  finishRoasting,
  holdComponent,
  leaveSandwich,
  moveComponent,
  moveMarshmallow,
  operateMachine,
  placeComponent,
  stepRitual,
  takeSandwich,
  summariseRoast,
  tendFire,
  type MachineAction,
  type RitualState,
  type SandwichRecord,
} from '@somemore/sim';
import { compareStampedInputs, type InputIntent, type StampedInput } from '@somemore/protocol';

function toMachineAction(control: string, program: string | undefined): MachineAction | null {
  switch (control) {
    case 'load':
      return { type: 'load' };
    case 'close_door':
      return { type: 'close-door' };
    case 'engage_latch':
      return { type: 'engage-latch' };
    case 'set_program':
      return { type: 'set-program', program: (program ?? 'standard') as 'standard' | 'soft-set' | 'deep-freeze' };
    case 'confirm':
      return { type: 'confirm' };
    case 'pull_lever':
      return { type: 'pull-lever' };
    case 'release_latch':
      return { type: 'release-latch' };
    case 'open_door':
      return { type: 'open-door' };
    case 'take_sandwich':
      return { type: 'take-sandwich' };
    case 'reset':
      return { type: 'reset' };
    default:
      return null;
  }
}

/**
 * Whose hands an intent came from, and what is in them. Once it is off the tray
 * a s'more is in the hand of whoever took it, and nobody else's.
 */
export interface Hands {
  readonly ours: boolean;
  smore: SandwichRecord | null;
}

const OUR_HANDS: Hands = { ours: true, smore: null };

/** Apply one replicated intent to a local simulation. */
export function applyIntent(ritual: RitualState, intent: InputIntent, hands: Hands = OUR_HANDS): void {
  switch (intent.kind) {
    case 'begin_roast':
      beginRoasting(ritual, hands.ours ? 'ours' : 'theirs');
      return;
    case 'move_marshmallow':
      moveMarshmallow(ritual, intent.position, intent.rotation, intent.blow);
      return;
    case 'blow_out':
      blowOutMarshmallow(ritual);
      return;
    case 'finish_roast':
      finishRoasting(ritual);
      return;
    case 'tend_fire': {
      const { stage } = ritual;
      if (intent.action.action === 'add_log') {
        tendFire(ritual, {
          type: 'add-log',
          woodId: intent.action.woodId,
          grade: intent.action.grade,
          ...(intent.action.spot ? { spot: intent.action.spot } : {}),
        });
      } else if (intent.action.action === 'move_log') {
        tendFire(ritual, { type: 'move-log', logId: intent.action.logId, spot: intent.action.spot });
      } else if (intent.action.action === 'rake') {
        tendFire(ritual, { type: 'rake' });
      } else if (intent.action.action === 'bank') {
        tendFire(ritual, { type: 'bank', strength: intent.action.strength });
      } else if (intent.action.action === 'strike') {
        tendFire(ritual, { type: 'strike' });
      } else {
        tendFire(ritual, { type: 'fan', strength: intent.action.strength });
      }
      if (!hands.ours) ritual.stage = stage;
      return;
    }
    case 'hold_component':
      if (intent.assist !== undefined && intent.assist !== null) ritual.assembly.assist = intent.assist;
      holdComponent(ritual, intent.component ?? undefined);
      return;
    case 'move_component':
      moveComponent(ritual, intent.offset, intent.rotation);
      return;
    case 'place_component':
      placeComponent(ritual);
      return;
    case 'leave_offering':
      if (hands.ours) leaveSandwich(ritual, intent.position.x, intent.position.z);
      else if (hands.smore && leaveSandwich(ritual, intent.position.x, intent.position.z, hands.smore)) hands.smore = null;
      return;
    case 'machine_control': {
      /*
       * `take_sandwich` is a *ritual* intent, not a machine control.
       *
       * `operateMachine` moves the machine and nothing else: the bite state is
       * never created, `sandwichAge` never resets, and the stage never becomes
       * `eating`. Both mappings had the same gap, so they agreed with each
       * other and the drift test passed — but a player taking their own
       * sandwich calls `takeSandwich`, so the acting client did one thing and
       * every other client did another, at exactly the moment the ritual
       * hands the product over. ADR-0006 replicates intents; this is one.
       */
      if (intent.control === 'take_sandwich') {
        const taken = takeSandwich(ritual, hands.ours);
        if (taken && !hands.ours) hands.smore = taken;
        return;
      }
      const action = toMachineAction(intent.control, intent.program);
      if (action !== null) operateMachine(ritual, action);
      return;
    }
    // Props and gestures are replicated for presentation but change no
    // simulation state, so a replay ignores them and still matches exactly.
    case 'move_prop':
    case 'gesture':
      return;
  }
}

/**
 * A client-side simulation driven purely by the replicated input stream.
 *
 * Inputs are queued and applied on the tick the server stamped them with, then
 * the ritual is stepped once per tick. Two mirrors fed the same stamped inputs
 * — one incrementally from live relays, one in a batch from a late joiner's
 * snapshot — must end up identical. That is the whole claim of ADR-0006.
 *
 * It is nobody's page, so everybody who does anything here is somebody else.
 */
export class SimMirror {
  readonly ritual: RitualState;
  private readonly queue: StampedInput[] = [];
  private readonly hands = new Map<string, Hands>();
  tick = 0;

  constructor(seed: number, environmentId: string) {
    this.ritual = createRitual({ campsiteSeed: seed, environmentId });
  }

  enqueue(...inputs: StampedInput[]): this {
    this.queue.push(...inputs);
    this.queue.sort(compareStampedInputs);
    return this;
  }

  /** Advance to `targetTick`, applying each input on the tick it belongs to. */
  advanceTo(targetTick: number): this {
    while (this.tick <= targetTick) {
      while (this.queue.length > 0 && (this.queue[0] as StampedInput).tick === this.tick) {
        const { accountId, intent } = this.queue.shift() as StampedInput;
        const hands = this.hands.get(accountId) ?? { ours: false, smore: null };
        this.hands.set(accountId, hands);
        applyIntent(this.ritual, intent, hands);
      }
      stepRitual(this.ritual, SIM_DT);
      this.tick += 1;
    }
    return this;
  }

  /** Anything still queued for a tick we have already passed. */
  get pending(): number {
    return this.queue.length;
  }
}

/**
 * A comparable fingerprint of a simulated world.
 *
 * Log ids come from a process-global counter, so they differ between two
 * rituals constructed at different moments and are deliberately excluded; every
 * value that everybody at the fire can see is included, patch by patch. What
 * each of them is doing, and has in their own hand, is not the same for all of
 * them and is not in here.
 */
export function digest(ritual: RitualState): unknown {
  return {
    making: ritual.making,
    elapsed: round(ritual.elapsed),
    marshmallow: {
      rotation: ritual.marshmallow.rotation,
      angularVelocity: ritual.marshmallow.angularVelocity,
      position: ritual.marshmallow.position,
      melt: ritual.marshmallow.melt,
      sag: ritual.marshmallow.sag,
      fallen: ritual.marshmallow.fallen,
      burning: ritual.marshmallow.burning,
      elapsed: round(ritual.marshmallow.elapsed),
      rotationTravel: ritual.marshmallow.rotationTravel,
      flameSeconds: ritual.marshmallow.flameSeconds,
      ignitionCount: ritual.marshmallow.ignitionCount,
      patches: ritual.marshmallow.patches.map((patch) => ({
        row: patch.row,
        column: patch.column,
        temperatureC: patch.temperatureC,
        moisture: patch.moisture,
        brown: patch.brown,
        char: patch.char,
        blister: patch.blister,
        aflame: patch.aflame,
        fuel: patch.fuel,
      })),
    },
    roast: summariseRoast(ritual.marshmallow),
    fire: {
      emberMass: ritual.fire.emberMass,
      emberTemp: ritual.fire.emberTemp,
      oxygen: ritual.fire.oxygen,
      combustion: ritual.fire.combustion,
      flame: ritual.fire.flame,
      flameHeight: ritual.fire.flameHeight,
      smoke: ritual.fire.smoke,
      windSpeed: ritual.fire.windSpeed,
      elapsed: round(ritual.fire.elapsed),
      logs: ritual.fire.logs.map((log) => ({
        woodId: log.woodId,
        mass: log.mass,
        moisture: log.moisture,
        ignition: log.ignition,
        spot: log.spot,
        burnedFor: log.burnedFor,
      })),
    },
    machine: { stage: ritual.machine.stage, progress: ritual.machine.progress },
    /*
     * What the ritual has produced and where it ended up.
     *
     * `offering` is in here because it is the one piece of ritual state the
     * wildlife model reads: an offering on one client and not on the other is
     * two different object lists, which is two different sets of animals, and
     * the whole of ADR-0006 is that this cannot happen.
     */
    onTray: ritual.onTray === null ? null : ritual.onTray.class,
    offering:
      ritual.offering === null
        ? null
        : { x: ritual.offering.x, z: ritual.offering.z, class: ritual.offering.sandwich.class },
  };
}

/** Floating-point accumulation of `elapsed` is not the thing under test. */
function round(value: number): number {
  return Number(value.toFixed(6));
}
