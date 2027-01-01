/**
 * The things at a campsite that are found by looking at them.
 *
 * Twenty-eight of the catalogue's forty-seven secrets: a shelf of shift
 * entries that stop in the middle of a sentence, three coffee cans with their
 * lids rusted on, a stake whose number does not follow. Each of them is on,
 * in or under what its campsite's file says it is, and where that is belongs
 * to whatever it is on. What is kept here is what it is called, and whether
 * they have been down at it tonight.
 */

import type { MysteryChannel, SecretDefinition } from './discovery.js';

export interface Curio {
  readonly secretId: string;
  /** What there is to look at, in words for whoever is standing in front of it. */
  readonly label: string;
  /** Whether they have been down at this one tonight. */
  looked: boolean;
  /** What is on it, where that is all there is to it: it was left here by something that they have been told about already. */
  readonly reads?: string;
}

/** Channels whose default condition is `inspecting`, and so need a thing. */
const LOOKED_AT: readonly MysteryChannel[] = ['notes', 'strange-objects', 'serial-numbers', 'diagnostics'];

/** Whether this secret is one you find by looking at something. */
export function isLookedAt(secret: SecretDefinition): boolean {
  return secret.channels.some((channel) => LOOKED_AT.includes(channel));
}

/** Those of a campsite's secrets that are, and none of them looked at yet. */
export function curiosAmong(secrets: readonly SecretDefinition[]): Curio[] {
  return secrets.filter(isLookedAt).map(({ id, title, called }) => ({ secretId: id, label: called ?? title, looked: false }));
}

/** And whatever there is to read that was left behind by one that only ever happens once. */
export function curiosLeft(secrets: readonly SecretDefinition[], leftHere: readonly { readonly secretId: string }[]): Curio[] {
  return secrets.flatMap(({ id, leaves }) => (leaves && leftHere.some(({ secretId }) => secretId === id) ? [{ secretId: id, label: leaves.called, looked: false, reads: leaves.reads }] : []));
}

export function curioAt(curios: readonly Curio[], secretId: string): Curio | null {
  return curios.find((curio) => curio.secretId === secretId) ?? null;
}
