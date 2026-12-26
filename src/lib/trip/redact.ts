import { travel, contextOf, stopsOf } from './schedule';
import type { TripDoc } from './types';

/**
 * What a reader link may see. Built up field by field, so a field added to a
 * record later stays private until someone decides otherwise here.
 */
export function forReader(doc: TripDoc): TripDoc {
  const ctx = contextOf(doc);
  // Blurring where people sleep would change the walking times, so keep the
  // real minutes and hide only the spot.
  const minutes = new Map<string, number>();
  for (const day of doc.days) {
    const stops = stopsOf(doc, day.id);
    stops.forEach((s, i) => {
      const prev = stops[i - 1];
      if (prev && (prev.kind === 'stay' || s.kind === 'stay')) minutes.set(s.id, travel(prev, s, ctx).minutes);
    });
  }
  const blur = (n: number) => Math.round(n * 50) / 50;
  const place = <T extends TripDoc['stops'][number] | TripDoc['ideas'][number]>(p: T) => ({
    id: p.id, name: p.name, short: p.short, kind: p.kind, tz: p.tz, minutes: p.minutes,
    lat: p.kind === 'stay' ? blur(p.lat) : p.lat,
    lng: p.kind === 'stay' ? blur(p.lng) : p.lng,
    address: p.kind === 'stay' ? '' : p.address,
    opens: p.opens, closes: p.closes, meal: p.meal,
    note: p.notePrivate ? '' : p.note, notePrivate: false, addedBy: p.addedBy
  });
  return {
    trip: { ...doc.trip, rates: {} },
    travelers: doc.travelers.map((t) => ({
      id: t.id, name: t.name, role: t.role, joined: false, left: t.left, about: t.about
    })),
    days: doc.days.map((d) => ({ ...d, note: d.notePrivate ? '' : d.note, notePrivate: false })),
    stops: doc.stops.map((s) => ({
      ...place(s), dayId: s.dayId, pos: s.pos, fixedAt: s.fixedAt, mode: s.mode,
      travelMinutes: s.travelMinutes ?? minutes.get(s.id) ?? null, transportId: s.transportId,
      beside: s.beside, dropAskedBy: null
    })),
    ideas: doc.ideas.map((i) => ({
      ...place(i), status: i.status, dayId: i.dayId, reason: i.reason, droppedBy: i.droppedBy
    })),
    votes: doc.votes,
    stars: doc.stars,
    stays: doc.stays.map((s) => ({
      id: s.id, name: s.name, tz: s.tz, checkIn: s.checkIn, checkInMin: null, checkOut: s.checkOut,
      checkOutMin: null, address: '', lat: null, lng: null, booking: '', note: '', notePrivate: false
    })),
    transports: doc.transports.map((t) => ({
      ...t, booking: '', note: t.notePrivate ? '' : t.note, notePrivate: false
    })),
    expenses: [],
    photos: doc.photos,
    packing: []
  };
}
