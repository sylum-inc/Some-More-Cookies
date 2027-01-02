/**
 * What has been written down since the last time anybody looked.
 *
 * By the last one seen rather than by a count of them, because the logs are
 * trimmed from the front.
 */
export function since<T>(events: readonly T[], seen: { current: T | null }): readonly T[] {
  const last = events[events.length - 1] ?? null;
  if (last === seen.current) return NOTHING_NEW;
  const from = seen.current === null ? 0 : events.lastIndexOf(seen.current) + 1;
  seen.current = last;
  return events.slice(from);
}
const NOTHING_NEW: readonly never[] = [];
