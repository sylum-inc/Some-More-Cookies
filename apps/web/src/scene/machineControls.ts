/**
 * What on the SM-01 wants a hand next.
 *
 * One thing at a time. A control is worth lighting because it is the next step,
 * which is not the same as because it would do something: an empty machine's
 * door shuts, and somebody standing there with a s'more should not be shown
 * the door.
 */

import type { MachineState } from '@somemore/sim';
import { CONFIRM, CONFIRM_TARGET, KEY, KEY_TARGET } from '../render/controlDesk.js';
import { BODY } from '../render/machineShell.js';

export type MachineControl = 'tray' | 'door' | 'latch' | 'confirm' | 'lever';

/**
 * What answers to a press, which is not what is drawn.
 *
 * A key is a couple of centimetres of a machine two metres off: a few dots to a
 * mouse and half a fingertip to a finger. So each has a clear box round it, in
 * the frame of the thing itself, and that is what gets pressed.
 */
export interface PressTarget {
  readonly at: readonly [number, number, number];
  readonly size: readonly [number, number, number];
}
export const LATCH_AT = [0.33, 0.56, BODY.depth / 2 + 0.055] as const;
export const LATCH_TARGET: PressTarget = { at: [0, -0.05, 0.01], size: [0.11, 0.21, 0.06] };
export const LEVER_TARGET: PressTarget = { at: [0.015, 0.11, 0.06], size: [0.11, 0.3, 0.12] };
export const PROGRAM_TARGET: PressTarget = {
  at: [0, 0, KEY.out / 2],
  size: [KEY_TARGET.width, KEY_TARGET.height, KEY.out + 0.01],
};
export const GO_TARGET: PressTarget = {
  at: [0, 0, CONFIRM.out / 2],
  size: [CONFIRM_TARGET.width, CONFIRM_TARGET.height, CONFIRM.out + 0.01],
};

export function nextControl(machine: MachineState): MachineControl | null {
  switch (machine.stage) {
    case 'idle':
      return machine.door > 0.6 ? 'tray' : 'door';
    case 'loaded':
    case 'unlatched':
      return 'door';
    case 'door-closed':
    case 'complete':
    case 'fault':
      return 'latch';
    case 'latched':
      return 'confirm';
    case 'armed':
      return 'lever';
    default:
      return null;
  }
}
