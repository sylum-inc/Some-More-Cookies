/**
 * The window handle the client exposes for inspection and for the end-to-end
 * suite.
 *
 * One type, declared once, in the app that populates it. The Playwright specs
 * used to carry their own looser copy — `store: { state: Record<string,
 * unknown> }`, a `three` with no renderer, no `walkable` — and nothing checked
 * either against the other (IMPLEMENTATION_PLAN S15). Every property here is
 * assigned somewhere in `main.tsx` or `App.tsx`; the specs read them through
 * this file, so a rename in one place is a compile error in the other.
 *
 * These are the *same* functions and objects the interface uses. Anything a
 * test can reach here, a player can reach by touching the world.
 */

import type { Hearth, PlayerState, WalkableWorld } from '@somemore/sim';
import type { Camera, Scene, WebGLRenderer } from 'three';
import type { Campfire } from './net/campfire.js';
import type { PlacedFind } from './scene/finds.js';
import type { Tracks } from './scene/tracks.js';
import type { Store } from './state/store.js';

export interface SomeMoreHandle {
  store: Store;
  /** The ritual actions the interface calls. Each takes what that action takes; the suite passes what the interface passes. */
  actions: Record<string, (...args: unknown[]) => unknown>;
  environments: readonly { id: string; name: string }[];
  /** Populated once the canvas exists; used by the screenshot harness. */
  three?: { gl: WebGLRenderer; scene: Scene; camera: Camera };
  /** The player being simulated, for inspection and end-to-end tests. */
  player?: PlayerState;
  walkable?: WalkableWorld;
  /** Where everybody's feet have been, on ground that keeps a print. */
  tracks?: Tracks;
  /** What there is to find here tonight and where it is looked at from, and what pressing the button for anything does. */
  finds?: readonly PlacedFind[];
  use?: (id: string) => void;
  /** The shared fire, present only while a link has brought this page to one. */
  campfire?: Campfire | null;
  /**
   * What the simulation says about a pit, so a test can assert the line the
   * world composes rather than a copy of it.
   *
   * The same function the client calls. A spec that carried its own copy of
   * these sentences would pass while the world said something else, which is
   * how the first version of the hearth test came to assert a campsite's
   * description of its own ground.
   */
  describeHearth?: (hearth: Hearth) => string | null;
  /** And what it says about the thing that carried off an offering. */
  describeOffering?: (taken: { readonly label: string }) => string;
}

declare global {
  interface Window {
    __someMore?: SomeMoreHandle;
  }
}
