import tzLookup from '@photostructure/tz-lookup';
import { posBetween, type Op } from './ops';
import { orderDay } from './order';
import { contextOf, stopsOf } from './schedule';
import { bestSlot, type OfferChange } from './toomuch';
import type { Idea, Kind, Place, Stop, TripDoc } from './types';

/** Turns what a person does into operations. Each one touches as few records as it can. */

export function zoneAt(lat: number, lng: number, fallback = 'UTC'): string {
  try {
    return tzLookup(lat, lng);
  } catch {
    return fallback;
  }
}

/** Typed travel times belong to a pair of stops; when the pair changes, they go back to an estimate. */
function forgetTyped(doc: TripDoc, before: Stop[], after: Stop[]): Op[] {
  const was = new Map(before.map((s, i) => [s.id, before[i - 1]?.id ?? null]));
  return after.flatMap((s, i): Op[] =>
    (s.travelMinutes !== null || s.mode !== null) && !s.transportId && was.has(s.id) && was.get(s.id) !== (after[i - 1]?.id ?? null)
      ? [{ t: 'set', entity: 'stop', id: s.id, fields: { travelMinutes: null, mode: null } }] : []);
}

/** Puts a stop at `index` among the other stops of `dayId`. Works for ideas too. */
export function moveOps(doc: TripDoc, id: string, dayId: string, index: number): Op[] {
  const rest = stopsOf(doc, dayId).filter((s) => s.id !== id);
  const pos = posBetween(rest[index - 1]?.pos, rest[index]?.pos);
  const idea = doc.ideas.find((i) => i.id === id);
  if (idea) return [{ t: 'place', id, dayId, pos }, ...forgetTyped(doc, rest, [...rest.slice(0, index), { ...rest[0]!, id, travelMinutes: null, mode: null }, ...rest.slice(index)].filter(Boolean))];
  const stop = doc.stops.find((s) => s.id === id);
  if (!stop) return [];
  const here = stop.dayId === dayId;
  const from = stopsOf(doc, stop.dayId);
  if (here && from.findIndex((s) => s.id === id) === index) return [];
  const moved: Op = { t: 'set', entity: 'stop', id, fields: here ? { pos } : { dayId, pos, fixedAt: null } };
  const after = [...rest.slice(0, index), { ...stop, dayId }, ...rest.slice(index)];
  if (here) return [moved, ...forgetTyped(doc, from, after)];
  const own: Op[] = stop.travelMinutes !== null || stop.mode !== null ? [{ t: 'set', entity: 'stop', id, fields: { travelMinutes: null, mode: null } }] : [];
  return [moved, ...own, ...forgetTyped(doc, from, from.filter((s) => s.id !== id)), ...forgetTyped(doc, rest, after).filter((o) => 'id' in o && o.id !== id)];
}

/** Puts an idea or a stop wherever it fits a day best. */
export function placeOps(doc: TripDoc, id: string, dayId: string): Op[] {
  const place = doc.ideas.find((i) => i.id === id) ?? doc.stops.find((s) => s.id === id);
  if (!place) return [];
  const probe: Stop = { fixedAt: null, transportId: null, beside: [], dropAskedBy: null, pos: 0, ...place, mode: null, travelMinutes: null, dayId };
  return moveOps(doc, id, dayId, bestSlot(doc, dayId, probe));
}

/** Takes a stop off its day. The stops after it forget times that were typed for the old neighbor. */
export function dropOps(doc: TripDoc, id: string, status: 'waiting' | 'dropped', reason = ''): Op[] {
  const stop = doc.stops.find((s) => s.id === id);
  if (!stop) return [];
  const from = stopsOf(doc, stop.dayId);
  return [{ t: 'unplace', id, status, reason }, ...forgetTyped(doc, from, from.filter((s) => s.id !== id))];
}

/** New order for a day. Only stops whose place really changes are written. */
export function orderOps(doc: TripDoc, dayId: string, ids: string[]): Op[] {
  const before = stopsOf(doc, dayId);
  const after = ids.flatMap((id) => before.find((s) => s.id === id) ?? []);
  // The longest run already in order keeps its positions.
  const best: { len: number; prev: number }[] = [];
  after.forEach((s, i) => {
    best[i] = { len: 1, prev: -1 };
    for (let j = 0; j < i; j++)
      if (after[j]!.pos < s.pos && best[j]!.len + 1 > best[i]!.len) best[i] = { len: best[j]!.len + 1, prev: j };
  });
  const keep = new Set<number>();
  for (let i = best.reduce((m, b, k) => (b.len > best[m]!.len ? k : m), 0); i >= 0 && best[i]; i = best[i]!.prev) keep.add(i);
  const ops: Op[] = [];
  let last: number | undefined;
  after.forEach((s, i) => {
    if (keep.has(i)) {
      last = s.pos;
      return;
    }
    const next = after.find((_, j) => j > i && keep.has(j))?.pos;
    last = posBetween(last, next);
    ops.push({ t: 'set', entity: 'stop', id: s.id, fields: { pos: last } });
  });
  return [...ops, ...forgetTyped(doc, before, after)];
}

export function tidyOps(doc: TripDoc, dayId: string): Op[] {
  const day = doc.days.find((d) => d.id === dayId);
  if (!day) return [];
  return orderOps(doc, dayId, orderDay(day, stopsOf(doc, dayId), contextOf(doc)).map((s) => s.id));
}

export function offerOps(doc: TripDoc, dayId: string, change: OfferChange): Op[] {
  switch (change.type) {
    case 'order': return orderOps(doc, dayId, change.stopIds);
    case 'move': return placeOps(doc, change.stopId, change.dayId);
    case 'drop': return dropOps(doc, change.stopId, 'waiting');
    case 'shorten': return [{ t: 'set', entity: 'stop', id: change.stopId, fields: { minutes: change.minutes } }];
    case 'start': return [{ t: 'set', entity: 'day', id: dayId, fields: { startMin: change.startMin } }];
    case 'ride': return [{ t: 'set', entity: 'stop', id: change.stopId, fields: { mode: change.mode } }];
  }
}

export function newIdea(p: { id: string; name: string; lat: number; lng: number; address?: string; kind?: Kind }): Idea {
  return { ...blankPlace(p), status: 'waiting', dayId: null, reason: '', droppedBy: null };
}
function blankPlace(p: { id: string; name: string; lat: number; lng: number; address?: string; kind?: Kind }): Place {
  return {
    id: p.id, name: p.name.trim().slice(0, 120) || 'Unnamed place', kind: p.kind ?? 'sight', lat: p.lat, lng: p.lng, tz: zoneAt(p.lat, p.lng),
    address: p.address ?? '', minutes: 60, opens: null, closes: null, meal: null, note: '', notePrivate: false, addedBy: null
  };
}

/** A day again, on another date: same stops, fresh IDs. Booked rides stay with the original. */
export function copyDayOps(doc: TripDoc, dayId: string, date: string, newId: () => string): Op[] {
  const day = doc.days.find((d) => d.id === dayId);
  if (!day) return [];
  const id = newId();
  return [
    { t: 'add', entity: 'day', item: { ...day, id, date, title: day.title } },
    ...stopsOf(doc, dayId).map((s): Op => ({ t: 'add', entity: 'stop', item: { ...s, id: newId(), dayId: id, transportId: null, dropAskedBy: null } }))
  ];
}
