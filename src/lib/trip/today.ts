import type { Timed } from './schedule';

const MIN = 60000;

/** Waiting is better done where you are than at a locked door, so only a booked ride sets its own time. */
export function leaveAt({ leg, startAt }: Timed): number {
  if (!leg) return startAt;
  return leg.transport ? leg.leaveAt : Math.max(leg.leaveAt, startAt - leg.minutes * MIN);
}

/** Index of the stop that comes next, or the number of stops when the day is done. */
export function nextIndex(items: Timed[], now: number): number {
  const i = items.findIndex((x) => x.startAt > now);
  return i < 0 ? items.length : i;
}

/** The booked ride you are sitting in, if any. */
export const aboard = ({ leg }: Timed, now: number) => (leg?.transport && now >= leg.leaveAt && now < leg.arriveAt ? leg.transport : null);

/** A later moment at which the stop after the next one has become the next: 10 minutes before it is time to go. */
export function stepOn(items: Timed[], now: number): number | null {
  const i = nextIndex(items, now);
  if (i >= items.length) return null;
  const after = items[i + 1];
  return Math.max(items[i]!.startAt, after ? leaveAt(after) - 10 * MIN : items[i]!.endAt);
}
