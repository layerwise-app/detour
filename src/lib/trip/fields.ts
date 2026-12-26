import { z } from 'zod';
import { cleanLine, cleanText } from './clean';
import { isCurrency, notACurrency } from './currency';
import { isDate, isTimeZone } from './time';
import { KINDS, MODES, type EntityName } from './types';

/**
 * 1 schema per kind of record. The browser, the server, and the trip file
 * import all go through these, so a field is checked the same way everywhere.
 */
const line = (max = 160) => z.string().max(max * 4).transform((v) => cleanLine(v, max));
const named = (max = 120) => line(max).refine((v) => v.length > 0, 'Needs a name');
const text = (max = 2000) => z.string().max(max * 2).transform((v) => cleanText(v, max));
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Not a valid ID');
const date = z.string().refine(isDate, 'Not a real date');
const tz = z.string().max(64).refine(isTimeZone, 'Not a time zone');
const minuteOfDay = z.number().int().min(0).max(2880);
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);
const currency = z.string().refine(isCurrency, { error: (issue) => notACurrency(String(issue.input)) });
export const rate = z.string().regex(/^\d{1,9}(\.\d{1,10})?$/, 'Type a rate such as 0.0502');

const beside = z.object({
  kind: z.enum(['river', 'water', 'hills', 'woods', 'town', 'ice']), name: line(60), lat, lng
});

const place = {
  id, name: named(), short: line(28).nullish(), kind: z.enum(KINDS), lat, lng, tz, address: line(240),
  minutes: z.number().int().min(0).max(1440),
  opens: minuteOfDay.nullable(), closes: minuteOfDay.nullable(),
  meal: z.enum(['breakfast', 'lunch', 'dinner']).nullable(),
  note: text(), notePrivate: z.boolean(), addedBy: id.nullable()
};

export const schemas = {
  trip: z.object({
    id, name: named(80), summary: text(600), currency,
    rates: z.record(currency, rate), mode: z.enum(MODES),
    pace: z.number().min(0.3).max(2),
    finePrint: line(200).nullish(), moment: z.object({ date, min: minuteOfDay }).nullish()
  }),
  traveler: z.object({
    id, name: named(60), role: z.enum(['planner', 'traveler']), joined: z.boolean(),
    left: z.boolean(), about: line(200)
  }),
  day: z.object({
    id, date, title: line(100), note: text(), notePrivate: z.boolean(),
    startMin: minuteOfDay, endMin: minuteOfDay
  }),
  stop: z.object({
    ...place, dayId: id, pos: z.number().finite(), fixedAt: minuteOfDay.nullable(),
    mode: z.enum(MODES).nullable(), travelMinutes: z.number().int().min(0).max(2880).nullable(),
    transportId: id.nullable(), beside: z.array(beside).max(12), dropAskedBy: id.nullable()
  }),
  idea: z.object({
    ...place, status: z.enum(['waiting', 'dropped']), dayId: id.nullable(),
    reason: line(300), droppedBy: id.nullable()
  }),
  stay: z.object({
    id, name: named(), address: line(240), lat: lat.nullable(), lng: lng.nullable(), tz,
    checkIn: date, checkInMin: minuteOfDay.nullable(), checkOut: date, checkOutMin: minuteOfDay.nullable(),
    booking: line(80), note: text(), notePrivate: z.boolean()
  }),
  transport: z.object({
    id, mode: z.enum(MODES), name: named(), fromName: line(), fromTz: tz, departDate: date,
    departMin: minuteOfDay, toName: line(), toTz: tz, arriveDate: date, arriveMin: minuteOfDay,
    booking: line(80), note: text(), notePrivate: z.boolean()
  }),
  expense: z.object({
    id, title: named(), amount: z.number().int().min(1).max(1e12), currency, date,
    paidBy: id, splitWith: z.array(id).min(1).max(50)
  }),
  photo: z.object({
    id, targetId: id.nullable(), dayId: id.nullable(),
    key: z.string().regex(/^(sample:[a-z0-9-]+|photos\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+)$/),
    alt: line(300), caption: line(300), credit: line(200),
    width: z.number().int().min(1).max(20000), height: z.number().int().min(1).max(20000),
    focus: z.string().regex(/^\d{1,3}% \d{1,3}%$/), addedBy: id.nullable()
  }),
  packing: z.object({ id, text: named(160), travelerId: id.nullable(), done: z.boolean() })
} satisfies Record<EntityName, z.ZodObject>;

/** Dropped from everything a reader link can reach. */
export const PRIVATE_FIELDS = {
  stay: ['address', 'lat', 'lng', 'booking'],
  transport: ['booking']
} as const;

/** Fields nobody may set by hand. */
export const LOCKED: Partial<Record<EntityName, readonly string[]>> = {
  trip: ['id'],
  traveler: ['id', 'joined', 'left'],
  stop: ['id', 'addedBy', 'dropAskedBy'],
  idea: ['id', 'addedBy', 'status', 'droppedBy'],
  photo: ['id', 'key', 'addedBy', 'width', 'height']
};

export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Something in it is not valid.';
  const where = issue.path.join(' › ');
  return where ? `${where}: ${issue.message}` : issue.message;
}
