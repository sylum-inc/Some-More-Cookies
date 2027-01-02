/**
 * A finger kept on something, for as long as it is held there.
 *
 * By a press on the thing itself, and then it goes wherever that slides; or by
 * a key or a button, and then it goes where they are looking. The water in a
 * rock pool, the water in the box at Ashfall and the sheet at Pine Hollow are
 * all touched like this, and none of them minds which it was.
 */

import { useEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';

export interface TouchedThing {
  /** What it is called, for as long as a finger is on it. */
  readonly id: () => string;
  /**
   * To whatever is seen along this line. `aimed` is false for a key, which
   * nobody has pointed at anything. False if there is nothing there to touch.
   */
  readonly reach: (from: THREE.Vector3, along: THREE.Vector3, aimed: boolean) => boolean;
  /** And away again. */
  readonly letGo: () => void;
  /** What a press on it is, for somebody who is not near enough to touch it. Told which mesh it was, and called for every press there is. */
  readonly press?: (on: THREE.Object3D) => void;
  /** What is holding a finger to it that is not a finger. */
  readonly dippingRef?: React.RefObject<number | 'key' | null> | undefined;
  /** Written here, so that a finger moved about on it does not turn their head. */
  readonly grabbedRef?: React.RefObject<string | null> | undefined;
}

type Handlers = Partial<Record<`on${string}`, (event: ThreeEvent<PointerEvent>) => void>>;

/** What a pointer turns into over something it can do something to. */
export const underAFinger = {
  onPointerOver: () => {
    document.body.style.cursor = 'pointer';
  },
  onPointerOut: () => {
    document.body.style.cursor = 'auto';
  },
};

export interface HeldFinger {
  /** For the mesh that is touched. */
  readonly onIt: Handlers;
  /** Every frame, for a key. True while anything at all has a finger to it. */
  readonly step: (camera: THREE.Camera) => boolean;
}

export function useHeldFinger(thing: TouchedThing): HeldFinger {
  const now = useRef(thing);
  now.current = thing;
  const finger = useRef<number | null>(null);
  const byKey = useRef(false);

  const held = useMemo((): HeldFinger & { readonly drop: () => void } => {
    const ahead = new THREE.Vector3();
    const drop = (): void => {
      if (finger.current === null) return;
      finger.current = null;
      const { grabbedRef, letGo } = now.current;
      if (grabbedRef) grabbedRef.current = null;
      letGo();
    };
    return {
      drop,
      onIt: {
        ...underAFinger,
        onPointerDown: (event) => {
          const { reach, id, grabbedRef } = now.current;
          if (finger.current !== null || !reach(event.ray.origin, event.ray.direction, true)) return;
          event.stopPropagation();
          finger.current = event.pointerId;
          if (grabbedRef) grabbedRef.current = id();
          try {
            (event.target as Element | null)?.setPointerCapture(event.pointerId);
          } catch {
            /* Older Safari. It still follows while it is over the thing. */
          }
        },
        onPointerMove: (event) => {
          if (finger.current !== event.pointerId) return;
          event.stopPropagation();
          // Let go of somewhere this never heard about.
          if (event.buttons === 0 && event.pointerType === 'mouse') drop();
          else now.current.reach(event.ray.origin, event.ray.direction, true);
        },
        onPointerUp: (event) => {
          if (finger.current !== event.pointerId) return;
          event.stopPropagation();
          drop();
        },
        onLostPointerCapture: drop,
        onClick: (event) => {
          event.stopPropagation();
          now.current.press?.(event.eventObject);
        },
      },
      step: (camera) => {
        if (finger.current !== null) return true;
        const { dippingRef, reach, letGo } = now.current;
        if ((dippingRef?.current ?? null) !== null) {
          byKey.current = true;
          reach(camera.position, camera.getWorldDirection(ahead), false);
        } else if (byKey.current) {
          byKey.current = false;
          letGo();
        }
        return byKey.current;
      },
    };
  }, []);
  // Gone from here with a finger still on it, it is let go of.
  useEffect(() => held.drop, [held]);
  return held;
}
