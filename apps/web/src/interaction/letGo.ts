/**
 * The end of whatever is being held down, wherever the finger is by then.
 *
 * Most of what is held here is slid as well, so it comes up somewhere else than
 * where it went down, often over a button that has nothing to do with it. The
 * whole page is listened to, and before anything on it.
 */

/** What was holding it: a finger or a mouse, by its number, or a key. */
export type HeldBy = number | 'key' | null | undefined;

const ENDS = ['pointerup', 'pointercancel', 'blur'] as const;

/**
 * Tells whoever asks each time something comes up, and gives them `was`, for
 * whether that was the one they are holding by.
 *
 * With the window gone from in front of them it is all of them, a key included,
 * because nothing says so when that comes up. But only the *window*: focus goes
 * from one button to the next by an event of the same name. Somebody with a
 * mouse who had pressed one thing and then held another was let go of just as
 * they took hold, and never heard more of their own call than the start of it.
 */
export function onLetGo(
  hear: (was: (by: HeldBy) => boolean, event: Event) => void,
  page: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
): () => void {
  const listen = (event: Event): void => {
    const all = event.type === 'blur';
    if (all && event.target !== page) return;
    const { pointerId } = event as PointerEvent;
    hear((by) => by !== null && by !== undefined && (all || by === pointerId), event);
  };
  for (const type of ENDS) page.addEventListener(type, listen, true);
  return () => {
    for (const type of ENDS) page.removeEventListener(type, listen, true);
  };
}
