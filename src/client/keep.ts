import { emptyDoc, type TripDoc } from '~/lib/trip/types';
import { Vault } from './vault';

export const vault = () => new Vault(localStorage);

/** Saves a trip in this browser only. Returns its ID, or null when the browser refuses. */
export function keepLocal(doc: TripDoc, me: string): string | null {
  const ok = vault().write({ v: 1, kind: 'local', doc, me, role: 'planner', cursor: 0, pending: [], log: [] });
  return ok ? doc.trip.id : null;
}

/** The same trip with new IDs everywhere, so it is nobody else's. */
export function freshCopy(doc: TripDoc, newId = () => crypto.randomUUID() as string): TripDoc {
  const ids = new Map<string, string>();
  const id = <T extends string | null>(old: T): T => {
    if (old === null) return old;
    if (!ids.has(old)) ids.set(old, newId());
    return ids.get(old) as T;
  };
  const out = emptyDoc({ ...doc.trip, id: id(doc.trip.id) });
  out.travelers = doc.travelers.map((t) => ({ ...t, id: id(t.id), joined: false }));
  out.days = doc.days.map((d) => ({ ...d, id: id(d.id) }));
  out.stops = doc.stops.map((s) => ({ ...s, id: id(s.id), dayId: id(s.dayId), transportId: id(s.transportId), addedBy: id(s.addedBy), dropAskedBy: null }));
  out.ideas = doc.ideas.map((s) => ({ ...s, id: id(s.id), dayId: id(s.dayId), addedBy: id(s.addedBy), droppedBy: id(s.droppedBy) }));
  out.votes = doc.votes.map((v) => ({ ...v, id: `${id(v.travelerId)}.${id(v.targetId)}`, travelerId: id(v.travelerId), targetId: id(v.targetId) }));
  out.stars = doc.stars.map((v) => ({ id: id(v.travelerId), travelerId: id(v.travelerId), targetId: id(v.targetId) }));
  out.stays = doc.stays.map((s) => ({ ...s, id: id(s.id) }));
  out.transports = doc.transports.map((s) => ({ ...s, id: id(s.id) }));
  out.expenses = doc.expenses.map((e) => ({ ...e, id: id(e.id), paidBy: id(e.paidBy), splitWith: e.splitWith.map((p) => id(p)) }));
  out.photos = doc.photos.filter((p) => p.key.startsWith('sample:')).map((p) => ({ ...p, id: id(p.id), targetId: id(p.targetId), dayId: id(p.dayId), addedBy: id(p.addedBy) }));
  out.packing = doc.packing.map((p) => ({ ...p, id: id(p.id), travelerId: id(p.travelerId) }));
  return out;
}

/**
 * Pages show samples without their private parts. This puts packing, expenses,
 * bookings, and addresses into the visitor's version, and leaves the order and
 * the places as the visitor left them.
 */
export function withPrivateParts(mine: TripDoc, whole: TripDoc): TripDoc {
  const from = new Map([...whole.stops, ...whole.ideas].map((p) => [p.id, p]));
  const typed = new Map(whole.stops.map((s) => [s.id, s.travelMinutes]));
  const place = <T extends TripDoc['stops'][number] | TripDoc['ideas'][number]>(p: T): T => {
    const w = from.get(p.id);
    return w ? { ...p, lat: w.lat, lng: w.lng, address: w.address, note: w.note, notePrivate: w.notePrivate } : p;
  };
  return {
    ...mine,
    trip: { ...mine.trip, rates: whole.trip.rates },
    days: mine.days.map((d) => {
      const w = whole.days.find((x) => x.id === d.id);
      return w ? { ...d, note: w.note, notePrivate: w.notePrivate } : d;
    }),
    // Times to a hidden address were filled in for the page. Here they can be worked out again.
    stops: mine.stops.map((s) => ({ ...place(s), travelMinutes: typed.get(s.id) === null ? null : s.travelMinutes })),
    ideas: mine.ideas.map(place),
    stays: whole.stays, transports: whole.transports, expenses: whole.expenses, packing: whole.packing
  };
}
