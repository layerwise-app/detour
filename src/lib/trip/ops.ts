import { z } from 'zod';
import { config } from '~/config';
import { firstIssue, LOCKED, schemas } from './fields';
import {
  COLLECTION, type Day, type EntityName, type Idea, type Photo, type Place, type Role, type Stop, type Traveler, type TripDoc
} from './types';

/**
 * Every edit is a small operation on 1 record. The same reducer runs in a
 * browser-only trip, in the optimistic copy of a shared trip, and on the
 * server, so the rules about roles and stars cannot drift apart.
 */
type Item = { id: string } & Record<string, unknown>;

export type Op =
  | { t: 'set'; entity: EntityName; id: string; fields: Record<string, unknown> }
  | { t: 'add'; entity: Exclude<EntityName, 'trip'>; item: Item }
  | { t: 'remove'; entity: Exclude<EntityName, 'trip' | 'stop'>; id: string }
  | { t: 'place'; id: string; dayId: string; pos: number }
  | { t: 'unplace'; id: string; status: 'waiting' | 'dropped'; reason: string }
  | { t: 'askDrop'; id: string }
  | { t: 'answerDrop'; id: string; drop: boolean }
  | { t: 'vote'; targetId: string; value: 1 | -1 | 0 }
  | { t: 'star'; targetId: string | null }
  | { t: 'swap'; a: string; b: string }
  /** Written by the server when an invitation is accepted or a photo is stored. */
  | { t: 'join'; traveler: Traveler }
  | { t: 'photo'; photo: Photo };

export type Actor = { id: string; role: Role };

/** An operation on its way to the server. `base` is the last change its author had seen. */
export type Envelope = { id: string; base: number; op: Op };

export type Change = {
  seq: number;
  opId: string;
  by: string;
  at: number;
  /** Name of the thing at the time, for the log. */
  label: string;
  op: Op;
  /** Set when this edit lost to an earlier one and was not applied. */
  lostTo: number | null;
};

const ref = z.string().min(1).max(80);
const fields = z.record(z.string().max(40), z.unknown());
const entity = z.enum(['traveler', 'day', 'stop', 'idea', 'stay', 'transport', 'expense', 'photo', 'packing']);

/** The shape of edits people may send. `join` and `photo` are missing on purpose. */
export const envelopeSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  base: z.number().int().min(0),
  op: z.discriminatedUnion('t', [
    z.object({ t: z.literal('set'), entity: z.union([z.literal('trip'), entity]), id: ref, fields }),
    z.object({ t: z.literal('add'), entity, item: z.looseObject({ id: ref }) }),
    z.object({ t: z.literal('remove'), entity: entity.exclude(['stop']), id: ref }),
    z.object({ t: z.literal('place'), id: ref, dayId: ref, pos: z.number() }),
    z.object({ t: z.literal('unplace'), id: ref, status: z.enum(['waiting', 'dropped']), reason: z.string().max(1000) }),
    z.object({ t: z.literal('askDrop'), id: ref }),
    z.object({ t: z.literal('answerDrop'), id: ref, drop: z.boolean() }),
    z.object({ t: z.literal('vote'), targetId: ref, value: z.union([z.literal(1), z.literal(-1), z.literal(0)]) }),
    z.object({ t: z.literal('star'), targetId: ref.nullable() }),
    z.object({ t: z.literal('swap'), a: ref, b: ref })
  ])
});

export class RuleError extends Error {}
const no = (message: string): never => {
  throw new RuleError(message);
};

const PLACE_FIELDS = new Set(['dayId', 'pos', 'fixedAt']);

/** Which part of which record an operation touches. 2 edits clash only when these overlap. */
export function touches(op: Op): string[] {
  switch (op.t) {
    case 'set':
      return [...new Set(Object.keys(op.fields).map((f) =>
        op.entity === 'stop' && PLACE_FIELDS.has(f) ? `${op.id}:place` : `${op.id}:${f}`))];
    case 'place': case 'unplace': case 'answerDrop':
      return [`${op.id}:place`];
    case 'swap':
      return [`${op.a}:date`, `${op.b}:date`];
    default:
      return [];
  }
}

export function labelOf(doc: TripDoc, op: Op): string {
  const find = (id: string) =>
    doc.stops.find((s) => s.id === id)?.name ?? doc.ideas.find((s) => s.id === id)?.name ?? '';
  switch (op.t) {
    case 'add': return String(op.item.name ?? op.item.title ?? op.item.text ?? op.item.date ?? '');
    case 'set': case 'remove': {
      if (op.entity === 'trip') return doc.trip.name;
      const row = (doc[COLLECTION[op.entity]] as Item[]).find((r) => r.id === op.id);
      return String(row?.name ?? row?.title ?? row?.text ?? row?.date ?? '');
    }
    case 'vote': return find(op.targetId);
    case 'star': return op.targetId ? find(op.targetId) : '';
    case 'join': return op.traveler.name;
    case 'photo': return op.photo.caption;
    case 'swap': {
      const d = (id: string) => doc.days.find((x) => x.id === id)?.date ?? '';
      return `${d(op.a)} ${d(op.b)}`;
    }
    default: return find(op.id);
  }
}

const patch = <T extends { id: string }>(rows: T[], id: string, fields: Partial<T>) =>
  rows.map((r) => (r.id === id ? { ...r, ...fields } : r));

const placeOf = (p: Place): Place => ({
  id: p.id, name: p.name, short: p.short, kind: p.kind, lat: p.lat, lng: p.lng, tz: p.tz, address: p.address,
  minutes: p.minutes, opens: p.opens, closes: p.closes, meal: p.meal, note: p.note,
  notePrivate: p.notePrivate, addedBy: p.addedBy
});

export const asStop = (p: Place, dayId: string, pos: number): Stop => ({
  ...placeOf(p), dayId, pos, fixedAt: null, mode: null, travelMinutes: null, transportId: null,
  beside: [], dropAskedBy: null
});

const asIdea = (s: Stop, status: Idea['status'], reason: string, by: string | null): Idea => ({
  ...placeOf(s), status, dayId: status === 'dropped' ? s.dayId : null, reason,
  droppedBy: status === 'dropped' ? by : null
});

/** Travelers other than `except` who starred this place. */
export function starredBy(doc: TripDoc, targetId: string, except?: string): string[] {
  return doc.stars.filter((s) => s.targetId === targetId && s.travelerId !== except).map((s) => s.travelerId);
}
const names = (doc: TripDoc, ids: string[]) =>
  ids.map((id) => doc.travelers.find((t) => t.id === id)?.name ?? 'someone').join(' and ');

const TRAVELER_MAY_ADD = new Set<EntityName>(['idea', 'stop', 'expense', 'packing', 'photo']);
const TRAVELER_MAY_SET = new Set<EntityName>(['idea', 'stop', 'packing']);

function mayTouch(doc: TripDoc, op: Op, actor: Actor) {
  if (actor.role === 'planner') return;
  const own = (entity: EntityName, id: string) => {
    if (entity === 'expense') return doc.expenses.find((e) => e.id === id)?.paidBy === actor.id;
    if (entity === 'photo') return doc.photos.find((p) => p.id === id)?.addedBy === actor.id;
    if (entity === 'idea') return doc.ideas.find((p) => p.id === id)?.addedBy === actor.id;
    if (entity === 'traveler') return id === actor.id;
    return entity === 'packing';
  };
  const ok =
    op.t === 'set' ? TRAVELER_MAY_SET.has(op.entity) ||
      (op.entity === 'traveler' && op.id === actor.id && !('role' in op.fields)) ||
      ((op.entity === 'photo' || op.entity === 'expense') && own(op.entity, op.id))
    : op.t === 'add' ? TRAVELER_MAY_ADD.has(op.entity)
    : op.t === 'remove' ? op.entity !== 'traveler' && own(op.entity, op.id)
    : op.t !== 'swap';
  if (!ok) no('Only a planner can change that.');
}

/** Applies 1 operation and returns the new trip. Throws RuleError with a plain sentence. */
export function applyOp(doc: TripDoc, op: Op, actor: Actor): TripDoc {
  mayTouch(doc, op, actor);
  switch (op.t) {
    case 'set': {
      for (const f of LOCKED[op.entity] ?? ['id']) if (f in op.fields) no('That cannot be changed by hand.');
      const parsed = schemas[op.entity].partial().strict().safeParse(op.fields);
      if (!parsed.success) return no(firstIssue(parsed.error));
      const fields = parsed.data;
      if (op.entity === 'trip') return { ...doc, trip: { ...doc.trip, ...(fields as object) } };
      const key = COLLECTION[op.entity];
      const rows = doc[key] as Item[];
      if (!rows.some((r) => r.id === op.id)) no('Someone removed that in the meantime.');
      if (op.entity === 'stop') refs(doc, fields);
      // A short name belongs to the name it was written for.
      if ((op.entity === 'stop' || op.entity === 'idea') && 'name' in fields && !('short' in fields)) Object.assign(fields, { short: null });
      if (op.entity === 'expense') money(doc, fields);
      if (op.entity === 'traveler' && 'role' in fields && fields.role !== 'planner') keepPlanner(doc, op.id);
      if (op.entity === 'day' && 'date' in fields && doc.days.some((d) => d.id !== op.id && d.date === fields.date))
        no('Another day already has that date.');
      return { ...doc, [key]: patch(rows, op.id, fields as Partial<Item>) };
    }
    case 'add': {
      const parsed = schemas[op.entity].strict().safeParse(op.item);
      if (!parsed.success) return no(firstIssue(parsed.error));
      const item = parsed.data as unknown as Item;
      const key = COLLECTION[op.entity];
      const rows = doc[key] as Item[];
      const taken = op.entity === 'stop' || op.entity === 'idea' ? [...doc.stops, ...doc.ideas] : rows;
      if (taken.some((r) => r.id === item.id)) no('That was already added.');
      const { limits } = config;
      if (op.entity === 'traveler' && doc.travelers.length >= limits.travelers) no(`A trip holds ${limits.travelers} people.`);
      if (op.entity === 'traveler') Object.assign(item, { joined: false, left: false });
      if (op.entity === 'day') {
        if (doc.days.length >= limits.tripDays) no(`A trip holds ${limits.tripDays} days.`);
        if (doc.days.some((d) => d.date === item.date)) no('That date is already in the trip.');
      }
      if (op.entity === 'stop' || op.entity === 'idea') {
        if (doc.stops.length + doc.ideas.length >= limits.stopsPerTrip) no(`A trip holds ${limits.stopsPerTrip} places.`);
        item.addedBy = actor.id;
        if (op.entity === 'stop') {
          Object.assign(item, { dropAskedBy: null });
          refs(doc, item);
          room(doc, item.dayId as string);
        } else Object.assign(item, { status: 'waiting', droppedBy: null });
      }
      if (op.entity === 'photo') {
        if (doc.photos.length >= limits.photosPerTrip) no(`A trip holds ${limits.photosPerTrip} photos.`);
        item.addedBy = actor.id;
      }
      if (op.entity === 'expense') {
        money(doc, item);
        if (actor.role !== 'planner' && item.paidBy !== actor.id) no('Add what you paid yourself, or ask a planner.');
      }
      return { ...doc, [key]: [...rows, item] };
    }
    case 'remove': {
      const key = COLLECTION[op.entity];
      const rows = doc[key] as Item[];
      if (!rows.some((r) => r.id === op.id)) return doc;
      if (op.entity === 'traveler') {
        keepPlanner(doc, op.id);
        // Their name stays for votes and expenses. Their star is released.
        return {
          ...doc,
          travelers: patch(doc.travelers, op.id, { left: true, joined: false }),
          stars: doc.stars.filter((s) => s.travelerId !== op.id),
          stops: doc.stops.map((s) => (s.dropAskedBy === op.id ? { ...s, dropAskedBy: null } : s))
        };
      }
      if (op.entity === 'day') {
        const stops = doc.stops.filter((s) => s.dayId === op.id);
        for (const s of stops) guardStar(doc, s, actor);
        return {
          ...doc, days: doc.days.filter((d) => d.id !== op.id),
          stops: doc.stops.filter((s) => s.dayId !== op.id),
          ideas: [
            ...doc.ideas.map((i) => (i.dayId === op.id ? { ...i, dayId: null } : i)),
            ...stops.map((s) => ({ ...asIdea(s, 'waiting', '', null), dayId: null }))
          ],
          photos: doc.photos.map((p) => (p.dayId === op.id ? { ...p, dayId: null } : p))
        };
      }
      if (op.entity === 'idea') {
        const idea = doc.ideas.find((i) => i.id === op.id)!;
        guardStar(doc, idea, actor);
        return {
          ...doc, ideas: doc.ideas.filter((i) => i.id !== op.id),
          votes: doc.votes.filter((v) => v.targetId !== op.id),
          stars: doc.stars.filter((s) => s.targetId !== op.id),
          photos: doc.photos.map((p) => (p.targetId === op.id ? { ...p, targetId: null } : p))
        };
      }
      const next = { ...doc, [key]: rows.filter((r) => r.id !== op.id) } as TripDoc;
      if (op.entity === 'transport')
        next.stops = doc.stops.map((s) => (s.transportId === op.id ? { ...s, transportId: null } : s));
      return next;
    }
    case 'place': {
      const idea = doc.ideas.find((i) => i.id === op.id);
      if (!idea) return no(doc.stops.some((s) => s.id === op.id) ? 'That place is already on a day.' : 'Someone removed that in the meantime.');
      refs(doc, { dayId: op.dayId });
      room(doc, op.dayId);
      if (!Number.isFinite(op.pos)) no('That spot does not exist.');
      return {
        ...doc, ideas: doc.ideas.filter((i) => i.id !== op.id),
        stops: [...doc.stops, asStop(idea, op.dayId, op.pos)]
      };
    }
    case 'unplace': {
      const stop = doc.stops.find((s) => s.id === op.id) ?? no('Someone removed that in the meantime.');
      guardStar(doc, stop, actor);
      return unplace(doc, stop, op.status, schemas.idea.shape.reason.parse(op.reason ?? ''), actor.id);
    }
    case 'askDrop': {
      const stop = doc.stops.find((s) => s.id === op.id) ?? no('Someone removed that in the meantime.');
      if (!starredBy(doc, stop.id, actor.id).length) no('Nobody else starred that, so you can drop it yourself.');
      return { ...doc, stops: patch(doc.stops, stop.id, { dropAskedBy: actor.id }) };
    }
    case 'answerDrop': {
      const stop = doc.stops.find((s) => s.id === op.id) ?? no('Someone removed that in the meantime.');
      const asker = stop.dropAskedBy ?? no('Nobody is asking about that place.');
      if (!starredBy(doc, stop.id).includes(actor.id)) no('Only the person who starred it can answer.');
      const kept = { ...doc, stops: patch(doc.stops, stop.id, { dropAskedBy: null }) };
      if (!op.drop) return kept;
      // Letting go also gives the star back. Anyone else's star still protects the place.
      const free = { ...doc, stars: doc.stars.filter((s) => !(s.targetId === stop.id && s.travelerId === actor.id)) };
      if (starredBy(free, stop.id).length) return free;
      return unplace(free, stop, 'dropped', '', asker);
    }
    case 'vote': {
      known(doc, op.targetId);
      const rest = doc.votes.filter((v) => !(v.targetId === op.targetId && v.travelerId === actor.id));
      if (![1, -1, 0].includes(op.value)) no('A vote is yes or no.');
      return {
        ...doc,
        votes: op.value === 0 ? rest : [...rest, { id: `${actor.id}.${op.targetId}`, targetId: op.targetId, travelerId: actor.id, value: op.value }]
      };
    }
    case 'star': {
      const rest = doc.stars.filter((s) => s.travelerId !== actor.id);
      if (op.targetId === null) return { ...doc, stars: rest };
      known(doc, op.targetId);
      return { ...doc, stars: [...rest, { id: actor.id, targetId: op.targetId, travelerId: actor.id }] };
    }
    case 'swap': {
      const a = doc.days.find((d) => d.id === op.a) ?? no('That day is gone.');
      const b = doc.days.find((d) => d.id === op.b) ?? no('That day is gone.');
      const date = (d: Day) => (d.id === a.id ? b.date : d.id === b.id ? a.date : d.date);
      return { ...doc, days: doc.days.map((d) => ({ ...d, date: date(d) })) };
    }
    case 'join': {
      const rest = doc.travelers.filter((t) => t.id !== op.traveler.id);
      return { ...doc, travelers: [...rest, op.traveler] };
    }
    case 'photo':
      if (doc.photos.length >= config.limits.photosPerTrip) no(`A trip holds ${config.limits.photosPerTrip} photos.`);
      return { ...doc, photos: [...doc.photos.filter((p) => p.id !== op.photo.id), op.photo] };
    default:
      return no('Unknown change.');
  }
}

function unplace(doc: TripDoc, stop: Stop, status: Idea['status'], reason: string, by: string): TripDoc {
  return {
    ...doc, stops: doc.stops.filter((s) => s.id !== stop.id),
    ideas: [...doc.ideas, asIdea(stop, status, reason, by)]
  };
}

function guardStar(doc: TripDoc, place: Place, actor: Actor) {
  const others = starredBy(doc, place.id, actor.id);
  if (others.length) no(`${place.name} is starred by ${names(doc, others)}. Ask first.`);
}

function known(doc: TripDoc, id: string) {
  if (!doc.stops.some((s) => s.id === id) && !doc.ideas.some((i) => i.id === id)) no('Someone removed that in the meantime.');
}

function refs(doc: TripDoc, f: Record<string, unknown>) {
  if ('dayId' in f && !doc.days.some((d) => d.id === f.dayId)) no('That day is gone.');
  if (f.transportId && !doc.transports.some((t) => t.id === f.transportId)) no('That ride is gone.');
}

function money(doc: TripDoc, f: Record<string, unknown>) {
  const ids = new Set(doc.travelers.map((t) => t.id));
  if ('paidBy' in f && !ids.has(f.paidBy as string)) no('Pick who paid.');
  if ('splitWith' in f && !(f.splitWith as string[]).every((i) => ids.has(i))) no('Pick who shares it.');
}

function room(doc: TripDoc, dayId: string) {
  if (doc.stops.filter((s) => s.dayId === dayId).length >= config.limits.stopsPerDay)
    no(`A day holds ${config.limits.stopsPerDay} stops.`);
}

function keepPlanner(doc: TripDoc, leaving: string) {
  if (!doc.travelers.some((t) => t.id !== leaving && t.role === 'planner' && !t.left))
    no('A trip needs at least 1 planner.');
}

/** A position between 2 neighbors, so moving a stop changes only that stop. */
export function posBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined) return after === undefined ? 1 : after - 1;
  return after === undefined ? before + 1 : (before + after) / 2;
}
