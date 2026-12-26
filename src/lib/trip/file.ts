import { z } from 'zod';
import { config } from '~/config';
import { firstIssue, schemas } from './fields';
import { clock, isDate, isTimeZone, parseClock } from './time';
import { minorDigits } from './money';
import { stopsOf } from './schedule';
import { emptyDoc, KINDS, MODES, type Photo, type Place, type TripDoc } from './types';

/**
 * The trip file: 1 JSON format for the sample trips, exports, and imports,
 * laid out the way a person would write it down. See "Trip files" in README.
 */
const time = z.string().refine((v) => parseClock(v) !== null, 'Use a time such as "9:40 AM"');
/** "1:10 AM +1" is the morning after. */
const timeNext = z.string().refine((v) => parseClock(v.replace(/\s*\+1$/, '')) !== null, 'Use a time such as "9:40 AM" or "1:10 AM +1"');
const date = z.string().refine(isDate, 'Use a date such as "2026-05-14"');
const zone = z.string().refine(isTimeZone, 'Use a time zone such as "Europe/Lisbon"');
const at = z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]);
const ref = z.string().min(1).max(64);
const str = z.string().max(5000);

const placeFile = z.strictObject({
  id: ref.optional(),
  name: str,
  short: str.optional(),
  kind: z.enum(KINDS).default('sight'),
  at,
  timeZone: zone.optional(),
  address: str.optional(),
  minutes: z.number().int().min(0).max(1440).default(60),
  opens: time.optional(),
  closes: time.optional(),
  meal: z.enum(['breakfast', 'lunch', 'dinner']).optional(),
  note: str.optional(),
  privateNote: z.boolean().optional(),
  by: ref.optional(),
  yes: z.array(ref).optional(),
  no: z.array(ref).optional(),
  star: z.array(ref).optional(),
  photo: z.strictObject({
    file: z.string().regex(/^[a-z0-9-]+$/), alt: str, caption: str.optional(), credit: str.optional(),
    width: z.number().int().default(1600), height: z.number().int().default(1067), focus: z.string().optional()
  }).optional()
});

const stopFile = placeFile.extend({
  fixed: timeNext.optional(),
  how: z.enum(MODES).optional(),
  travelMinutes: z.number().int().min(0).max(2880).optional(),
  ride: ref.optional(),
  beside: z.array(z.strictObject({ kind: z.enum(['river', 'water', 'hills', 'woods', 'town', 'ice']), name: str, at })).optional()
});

const tripFile = z.strictObject({
  detour: z.literal(1, 'This is not a trip file this version can read'),
  about: str.optional(),
  name: str,
  summary: str.optional(),
  finePrint: str.optional(),
  today: z.tuple([date, time]).optional(),
  timeZone: zone,
  currency: z.string(),
  rates: z.record(z.string(), z.string()).optional(),
  getAroundBy: z.enum(MODES).default('transit'),
  pace: z.number().optional(),
  travelers: z.array(z.strictObject({
    id: ref, name: str, role: z.enum(['planner', 'traveler']).default('traveler'), about: str.optional(), left: z.boolean().optional()
  })).min(1).max(config.limits.travelers),
  rides: z.array(z.strictObject({
    id: ref, name: str, mode: z.enum(MODES),
    from: str, departs: z.tuple([date, time]), fromZone: zone.optional(),
    to: str, arrives: z.tuple([date, time]), toZone: zone.optional(),
    booking: str.optional(), note: str.optional(), privateNote: z.boolean().optional()
  })).max(200).default([]),
  stays: z.array(z.strictObject({
    name: str, address: str.optional(), at: at.optional(), timeZone: zone.optional(),
    checkIn: z.union([z.tuple([date]), z.tuple([date, time])]),
    checkOut: z.union([z.tuple([date]), z.tuple([date, time])]),
    booking: str.optional(), note: str.optional(), privateNote: z.boolean().optional()
  })).max(100).default([]),
  days: z.array(z.strictObject({
    date, title: str.default(''), note: str.optional(), privateNote: z.boolean().optional(),
    starts: time.optional(), ends: timeNext.optional(),
    stops: z.array(stopFile).max(config.limits.stopsPerDay).default([])
  })).max(config.limits.tripDays),
  ideas: z.array(placeFile.extend({
    dropped: z.strictObject({ from: date.optional(), by: ref.optional(), why: str }).optional()
  })).max(config.limits.stopsPerTrip).default([]),
  expenses: z.array(z.strictObject({
    title: str, amount: z.string(), currency: z.string(), date, paidBy: ref, for: z.array(ref).optional()
  })).max(5000).default([]),
  packing: z.array(z.strictObject({ item: str, who: ref.optional(), done: z.boolean().optional() })).max(500).default([])
});

export type TripFile = z.input<typeof tripFile>;
export class TripFileError extends Error {}
const fail = (message: string): never => {
  throw new TripFileError(message);
};

const mins = (v: string | undefined, next = false) =>
  v === undefined ? null : parseClock(next ? v.replace(/\s*\+1$/, '') : v)! + (next && v.endsWith('+1') ? 1440 : 0);

/** Reads a trip file from text. Throws TripFileError with a sentence a person can act on. */
export function readTripFile(text: string, newId: () => string): TripDoc {
  if (text.length > config.limits.tripFileBytes) fail('That file is too large to be a trip.');
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\ufeff/, ''));
  } catch {
    return fail('That file is broken: it is not valid JSON. It may have been cut off while downloading.');
  }
  if (typeof raw !== 'object' || raw === null || !('detour' in raw))
    fail(`That is not a ${config.name} trip file. Download one under "Trip and files" to see what they look like.`);
  return buildDoc(raw, newId);
}

export function buildDoc(raw: unknown, newId: () => string): TripDoc {
  const parsed = tripFile.safeParse(raw);
  if (!parsed.success) return fail(`The trip file has a mistake at ${firstIssue(parsed.error)}`);
  const f = parsed.data;
  const doc = emptyDoc({
    id: newId(), name: f.name, summary: f.summary ?? '', currency: f.currency,
    rates: f.rates ?? {}, mode: f.getAroundBy, pace: f.pace ?? 1,
    finePrint: f.finePrint ?? null, moment: f.today ? { date: f.today[0], min: mins(f.today[1])! } : null
  });
  const people = new Map<string, string>();
  for (const t of f.travelers) {
    if (people.has(t.id)) fail(`2 travelers share the ID "${t.id}".`);
    people.set(t.id, newId());
    doc.travelers.push({ id: people.get(t.id)!, name: t.name, role: t.role, joined: false, left: t.left ?? false, about: t.about ?? '' });
  }
  if (!doc.travelers.some((t) => t.role === 'planner')) doc.travelers[0]!.role = 'planner';
  const who = (id: string) => people.get(id) ?? fail(`"${id}" is not one of the travelers in this file.`);
  const maybe = (id?: string) => (id ? who(id) : null);

  const rides = new Map<string, string>();
  for (const r of f.rides) {
    rides.set(r.id, newId());
    doc.transports.push({
      id: rides.get(r.id)!, mode: r.mode, name: r.name, fromName: r.from, fromTz: r.fromZone ?? f.timeZone,
      departDate: r.departs[0], departMin: mins(r.departs[1])!, toName: r.to, toTz: r.toZone ?? f.timeZone,
      arriveDate: r.arrives[0], arriveMin: mins(r.arrives[1])!, booking: r.booking ?? '', note: r.note ?? '',
      notePrivate: r.privateNote ?? false
    });
  }
  for (const s of f.stays)
    doc.stays.push({
      id: newId(), name: s.name, address: s.address ?? '', lat: s.at?.[0] ?? null, lng: s.at?.[1] ?? null,
      tz: s.timeZone ?? f.timeZone, checkIn: s.checkIn[0], checkInMin: mins(s.checkIn[1]),
      checkOut: s.checkOut[0], checkOutMin: mins(s.checkOut[1]), booking: s.booking ?? '', note: s.note ?? '',
      notePrivate: s.privateNote ?? false
    });

  const readPlace = (p: z.output<typeof placeFile>, dayId: string | null): Place => {
    const id = newId();
    p.yes?.forEach((v) => doc.votes.push({ id: `${who(v)}.${id}`, targetId: id, travelerId: who(v), value: 1 }));
    p.no?.forEach((v) => doc.votes.push({ id: `${who(v)}.${id}`, targetId: id, travelerId: who(v), value: -1 }));
    p.star?.forEach((v) => {
      if (doc.stars.some((s) => s.travelerId === who(v))) fail(`"${v}" has more than 1 star.`);
      doc.stars.push({ id: who(v), targetId: id, travelerId: who(v) });
    });
    if (p.photo)
      doc.photos.push({
        id: newId(), targetId: id, dayId, key: `sample:${p.photo.file}`, alt: p.photo.alt,
        caption: p.photo.caption ?? '', credit: p.photo.credit ?? '', width: p.photo.width,
        height: p.photo.height, focus: p.photo.focus ?? '50% 50%', addedBy: maybe(p.by)
      } satisfies Photo);
    return {
      id, name: p.name, short: p.short ?? null, kind: p.kind, lat: p.at[0], lng: p.at[1], tz: p.timeZone ?? f.timeZone,
      address: p.address ?? '', minutes: p.minutes, opens: mins(p.opens), closes: mins(p.closes),
      meal: p.meal ?? null, note: p.note ?? '', notePrivate: p.privateNote ?? false, addedBy: maybe(p.by)
    };
  };

  const days = new Map<string, string>();
  for (const d of f.days) {
    if (days.has(d.date)) fail(`2 days share the date ${d.date}.`);
    const dayId = newId();
    days.set(d.date, dayId);
    doc.days.push({
      id: dayId, date: d.date, title: d.title, note: d.note ?? '', notePrivate: d.privateNote ?? false,
      startMin: mins(d.starts) ?? config.planning.dayStart, endMin: mins(d.ends, true) ?? config.planning.dayEnd
    });
    d.stops.forEach((s, i) => {
      const ride = s.ride ? rides.get(s.ride) ?? fail(`${s.name} uses the ride "${s.ride}", which is not in this file.`) : null;
      doc.stops.push({
        ...readPlace(s, dayId), dayId, pos: i + 1, fixedAt: mins(s.fixed, true), mode: s.how ?? null,
        travelMinutes: s.travelMinutes ?? null, transportId: ride,
        beside: (s.beside ?? []).map((b) => ({ kind: b.kind, name: b.name, lat: b.at[0], lng: b.at[1] })),
        dropAskedBy: null
      });
    });
  }
  for (const i of f.ideas) {
    const from = i.dropped?.from ? days.get(i.dropped.from) ?? null : null;
    doc.ideas.push({
      ...readPlace(i, from), status: i.dropped ? 'dropped' : 'waiting', dayId: from,
      reason: i.dropped?.why ?? '', droppedBy: maybe(i.dropped?.by)
    });
  }
  for (const e of f.expenses) {
    const digits = minorDigits(e.currency);
    if (!/^\d{1,10}(\.\d+)?$/.test(e.amount)) fail(`"${e.amount}" for ${e.title} is not an amount.`);
    const [whole, part = ''] = e.amount.split('.');
    if (part.length > digits) fail(`"${e.amount}" has more decimals than ${e.currency} uses.`);
    doc.expenses.push({
      id: newId(), title: e.title, amount: Number(whole + part.padEnd(digits, '0')), currency: e.currency,
      date: e.date, paidBy: who(e.paidBy), splitWith: (e.for ?? f.travelers.map((t) => t.id)).map(who)
    });
  }
  for (const p of f.packing) doc.packing.push({ id: newId(), text: p.item, travelerId: maybe(p.who), done: p.done ?? false });
  return checkDoc(doc);
}

/** Runs every record through the shared schemas; also used when a browser trip is saved to an account. */
export function checkDoc(doc: TripDoc): TripDoc {
  const rows = <T>(schema: z.ZodType, list: T[], what: string): T[] =>
    list.map((row) => {
      const r = schema.safeParse(row);
      return r.success ? (r.data as T) : fail(`A ${what} has a mistake at ${firstIssue(r.error)}`);
    });
  const out: TripDoc = {
    trip: rows(schemas.trip, [doc.trip], 'trip')[0]!,
    travelers: rows(schemas.traveler, doc.travelers, 'traveler'),
    days: rows(schemas.day, doc.days, 'day'),
    stops: rows(schemas.stop, doc.stops, 'stop'),
    ideas: rows(schemas.idea, doc.ideas, 'idea'),
    stays: rows(schemas.stay, doc.stays, 'stay'),
    transports: rows(schemas.transport, doc.transports, 'ride'),
    expenses: rows(schemas.expense, doc.expenses, 'cost'),
    photos: rows(schemas.photo, doc.photos, 'photo'),
    packing: rows(schemas.packing, doc.packing, 'packing item'),
    votes: [], stars: []
  };
  const has = (list: { id: string }[]) => new Set(list.map((x) => x.id));
  const [people, days, rides, targets] = [
    has(out.travelers), has(out.days), has(out.transports), has([...out.stops, ...out.ideas])
  ];
  if (targets.size !== out.stops.length + out.ideas.length) fail('2 places share an ID.');
  if (out.stops.some((s) => !days.has(s.dayId))) fail('A stop belongs to a day that is not there.');
  if (out.stops.some((s) => s.transportId && !rides.has(s.transportId))) fail('A stop uses a ride that is not there.');
  if (out.expenses.some((e) => !people.has(e.paidBy) || !e.splitWith.every((p) => people.has(p)))) fail('A cost belongs to someone who is not there.');
  const seen = new Set<string>();
  for (const v of doc.votes) {
    if (!people.has(v.travelerId) || !targets.has(v.targetId)) continue;
    const id = `${v.travelerId}.${v.targetId}`;
    if (!seen.has(id)) out.votes.push({ id, targetId: v.targetId, travelerId: v.travelerId, value: v.value === -1 ? -1 : 1 });
    seen.add(id);
  }
  for (const s of doc.stars) {
    if (!people.has(s.travelerId) || !targets.has(s.targetId) || seen.has(s.travelerId)) continue;
    seen.add(s.travelerId);
    out.stars.push({ id: s.travelerId, targetId: s.targetId, travelerId: s.travelerId });
  }
  return out;
}

const stripEmpty = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length))) as T;

export function writeTripFile(doc: TripDoc): string {
  const slugs = new Map<string, string>();
  for (const t of doc.travelers) {
    const base = t.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '') || 'traveler';
    let slug = base;
    for (let n = 2; [...slugs.values()].includes(slug); n++) slug = `${base}${n}`;
    slugs.set(t.id, slug);
  }
  const zones = new Map<string, number>();
  for (const s of [...doc.stops, ...doc.ideas]) zones.set(s.tz, (zones.get(s.tz) ?? 0) + 1);
  const home = [...zones].sort((a, b) => b[1] - a[1])[0]?.[0] ?? doc.stays[0]?.tz ?? 'UTC';
  const tz = (v: string) => (v === home ? undefined : v);
  const who = (id: string | null) => (id ? slugs.get(id) : undefined);
  const next = (m: number | null) => (m === null ? undefined : clock(m) + (m >= 1440 ? ' +1' : ''));
  const place = (p: Place) => {
    const votes = (v: number) => doc.votes.filter((x) => x.targetId === p.id && x.value === v).map((x) => who(x.travelerId)!).filter(Boolean);
    const photo = doc.photos.find((x) => x.targetId === p.id && x.key.startsWith('sample:'));
    return {
      name: p.name, short: p.short, kind: p.kind, at: [p.lat, p.lng], timeZone: tz(p.tz), address: p.address, minutes: p.minutes,
      opens: next(p.opens)?.replace(' +1', ''), closes: next(p.closes)?.replace(' +1', ''), meal: p.meal, note: p.note,
      privateNote: p.notePrivate, by: who(p.addedBy), yes: votes(1), no: votes(-1),
      star: doc.stars.filter((s) => s.targetId === p.id).map((s) => who(s.travelerId)!),
      photo: photo && stripEmpty({
        file: photo.key.slice(7), alt: photo.alt, caption: photo.caption, credit: photo.credit,
        width: photo.width, height: photo.height, focus: photo.focus
      })
    };
  };
  const amount = (n: number, c: string) => {
    const d = minorDigits(c);
    const s = String(n).padStart(d + 1, '0');
    return d ? `${s.slice(0, -d)}.${s.slice(-d)}` : s;
  };
  const dateOf = new Map(doc.days.map((d) => [d.id, d.date]));
  const file = stripEmpty({
    detour: 1, name: doc.trip.name, summary: doc.trip.summary, finePrint: doc.trip.finePrint,
    today: doc.trip.moment ? [doc.trip.moment.date, clock(doc.trip.moment.min)] : undefined, timeZone: home, currency: doc.trip.currency,
    rates: Object.keys(doc.trip.rates).length ? doc.trip.rates : undefined, getAroundBy: doc.trip.mode, pace: doc.trip.pace,
    travelers: doc.travelers.map((t) => stripEmpty({ id: who(t.id), name: t.name, role: t.role, about: t.about, left: t.left })),
    rides: doc.transports.map((t) => stripEmpty({
      id: t.id, name: t.name, mode: t.mode, from: t.fromName, departs: [t.departDate, clock(t.departMin)], fromZone: tz(t.fromTz),
      to: t.toName, arrives: [t.arriveDate, clock(t.arriveMin)], toZone: tz(t.toTz), booking: t.booking, note: t.note, privateNote: t.notePrivate
    })),
    stays: doc.stays.map((s) => stripEmpty({
      name: s.name, address: s.address, at: s.lat !== null && s.lng !== null ? [s.lat, s.lng] : undefined, timeZone: tz(s.tz),
      checkIn: [s.checkIn, next(s.checkInMin)].filter(Boolean), checkOut: [s.checkOut, next(s.checkOutMin)].filter(Boolean),
      booking: s.booking, note: s.note, privateNote: s.notePrivate
    })),
    days: [...doc.days].sort((a, b) => (a.date < b.date ? -1 : 1)).map((d) => stripEmpty({
      date: d.date, title: d.title, note: d.note, privateNote: d.notePrivate, starts: clock(d.startMin), ends: next(d.endMin),
      stops: stopsOf(doc, d.id).map((s) => stripEmpty({
        ...place(s), minutes: s.minutes, fixed: next(s.fixedAt), how: s.mode, travelMinutes: s.travelMinutes ?? undefined,
        ride: s.transportId, beside: s.beside.map((b) => ({ kind: b.kind, name: b.name, at: [b.lat, b.lng] }))
      }))
    })),
    ideas: doc.ideas.map((i) => stripEmpty({
      ...place(i),
      dropped: i.status === 'dropped'
        ? { ...stripEmpty({ from: i.dayId ? dateOf.get(i.dayId) : undefined, by: who(i.droppedBy) }), why: i.reason } : undefined
    })),
    expenses: doc.expenses.map((e) => ({
      title: e.title, amount: amount(e.amount, e.currency), currency: e.currency, date: e.date, paidBy: who(e.paidBy),
      for: e.splitWith.map((p) => who(p))
    })),
    packing: doc.packing.map((p) => stripEmpty({ item: p.text, who: who(p.travelerId), done: p.done }))
  });
  return JSON.stringify(file, null, 2) + '\n';
}
