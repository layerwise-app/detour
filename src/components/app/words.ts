import { clock, duration, shortDate, weekday } from '~/lib/trip/time';
import type { Change } from '~/lib/trip/ops';
import type { Kind, Mode, TripDoc } from '~/lib/trip/types';

export const KIND_NAMES: readonly (readonly [Kind, string])[] = [
  ['sight', 'Sight'], ['outdoors', 'Outdoors'], ['food', 'Food or drink'], ['shop', 'Shop or market'], ['station', 'Station or airport'], ['stay', 'Place to stay'], ['other', 'Something else']
];
export const MODE_NAMES: readonly (readonly [Mode, string])[] = [
  ['walk', 'On foot'], ['bike', 'Bike'], ['transit', 'Bus, metro, or taxi'], ['train', 'Train'], ['car', 'Car'], ['ferry', 'Ferry'], ['flight', 'Flight']
];
export const dayName = (date: string) => `${weekday(date)}, ${shortDate(date)}`;
export const byDate = <T extends { date: string }>(rows: T[]) => [...rows].sort((a, b) => (a.date < b.date ? -1 : 1));
export const nameOf = (doc: TripDoc, id: string | null) => doc.travelers.find((t) => t.id === id)?.name ?? 'Someone';

const FIELD: Record<string, string> = {
  minutes: 'time there', fixedAt: 'fixed time', note: 'note', name: 'name', opens: 'opening time', closes: 'closing time', mode: 'way there',
  travelMinutes: 'travel time', kind: 'kind', meal: 'meal', address: 'address', startMin: 'start', endMin: 'end', title: 'title', date: 'date',
  rates: 'rates', currency: 'currency', pace: 'walking pace', summary: 'summary', booking: 'booking number', transportId: 'booked ride', notePrivate: 'who sees the note', role: 'role', about: 'line about them'
};

/** 1 line of the log, in words. */
export function describe(c: Change, doc: TripDoc): string {
  const { op } = c;
  const label = c.label || 'something';
  const day = (id: unknown) => {
    const d = doc.days.find((x) => x.id === id);
    return d ? weekday(d.date) : 'another day';
  };
  switch (op.t) {
    case 'set': {
      const f = op.fields;
      if (op.entity === 'packing' && 'done' in f) return `${f.done ? 'packed' : 'unpacked'} ${label}`;
      if ('dayId' in f) return `moved ${label} to ${day(f.dayId)}`;
      if ('pos' in f) return `moved ${label}`;
      if (typeof f.minutes === 'number') return `gave ${label} ${duration(f.minutes)}`;
      if (typeof f.fixedAt === 'number') return `fixed ${label} at ${clock(f.fixedAt)}`;
      return `changed the ${Object.keys(f).map((k) => FIELD[k] ?? k).join(' and ')} of ${op.entity === 'trip' ? 'the trip' : op.entity === 'day' ? day(op.id) : label}`;
    }
    case 'add': return op.entity === 'day' ? `added ${shortDate(String(op.item.date))}` : `added ${label}`;
    case 'remove': return op.entity === 'day' ? 'removed a day' : op.entity === 'traveler' ? `took ${label} off the trip` : `deleted ${label}`;
    case 'place': return `put ${label} on ${day(op.dayId)}`;
    case 'unplace': return op.status === 'dropped' ? `dropped ${label}` : `put ${label} back with the ideas`;
    case 'askDrop': return `asked to drop ${label}`;
    case 'answerDrop': return op.drop ? `let ${label} go` : `kept ${label}`;
    case 'vote': return op.value === 0 ? `took back a vote on ${label}` : `voted ${op.value === 1 ? 'yes' : 'no'} on ${label}`;
    case 'star': return op.targetId ? `starred ${label}` : 'took back a star';
    case 'swap': return 'swapped 2 days';
    case 'join': return 'joined the trip';
    case 'photo': return 'added a photo';
  }
}
