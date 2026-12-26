import { config, type MealName } from '~/config';
import { bearing, distance, estimateMinutes, guessMode } from './geo';
import { addDays, localDate, localMinutes, toUtc } from './time';
import type { Day, Mode, Stop, Transport, TripDoc } from './types';

const MIN = 60000;

export type Context = {
  mode: Mode;
  pace: number;
  transports: ReadonlyMap<string, Transport>;
  /**
   * The stop each one was reached from when its way of travel was typed. A
   * typed time belongs to that pair, so it is ignored in any other order.
   */
  cameFrom?: ReadonlyMap<string, string | null>;
};

export type Leg = {
  mode: Mode;
  /** Everything without a booking says "about", typed or not: nobody knows the traffic. */
  about: boolean;
  minutes: number;
  meters: number;
  heading: number;
  leaveAt: number;
  arriveAt: number;
  /** Minutes spent waiting for the booked departure. */
  wait: number;
  transport: Transport | null;
};

export type Problem =
  | { kind: 'late'; stopId: string; by: number }
  | { kind: 'missed'; stopId: string; by: number }
  | { kind: 'closed'; stopId: string; by: number }
  | { kind: 'over'; by: number };

export type Timed = {
  stop: Stop;
  /** Null for the first stop of the day. */
  leg: Leg | null;
  arriveAt: number;
  /** Waiting for the doors, the table, or the fixed time. */
  wait: number;
  startAt: number;
  endAt: number;
  problem: Problem | null;
  /** The meal lands outside its hours. A remark, not a failure. */
  mealOff: boolean;
};

export type DayPlan = {
  day: Day;
  items: Timed[];
  startAt: number;
  endAt: number;
  /** The end of the page: bedtime, unless a booked night train runs past it. */
  limitAt: number;
  /** Minutes that do not fit. 0 when the day works. */
  over: number;
  problems: Problem[];
  works: boolean;
  walking: number;
  traveling: number;
  visiting: number;
  waiting: number;
};

export function contextOf(doc: TripDoc): Context {
  return {
    mode: doc.trip.mode,
    pace: doc.trip.pace,
    transports: new Map(doc.transports.map((t) => [t.id, t])),
    cameFrom: new Map(doc.days.flatMap((d) => stopsOf(doc, d.id).map((s, i, all) => [s.id, all[i - 1]?.id ?? null] as const)))
  };
}

export function stopsOf(doc: TripDoc, dayId: string): Stop[] {
  return doc.stops
    .filter((s) => s.dayId === dayId)
    .sort((a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1));
}

export function travel(from: Stop, to: Stop, ctx: Context) {
  const meters = distance(from, to);
  const same = !ctx.cameFrom?.has(to.id) || ctx.cameFrom.get(to.id) === from.id;
  const mode = (same ? to.mode : null) ?? guessMode(meters, ctx.mode);
  const typed = same ? to.travelMinutes : null;
  return { meters, mode, minutes: typed ?? estimateMinutes(meters, mode, ctx.pace) };
}

/** An opening hour or meal hour as an instant on the day we are actually there. */
function hourOn(utc: number, minutes: number, tz: string) {
  return toUtc(localDate(utc, tz), minutes, tz);
}

/** Works out 1 stop, given the one before it. All times are instants. */
export function advance(prev: Timed | null, stop: Stop, day: Day, ctx: Context): Timed {
  let leg: Leg | null = null;
  let arriveAt: number;
  let missed = 0;
  if (prev) {
    const booked = stop.transportId ? ctx.transports.get(stop.transportId) ?? null : null;
    const { meters, mode, minutes } = travel(prev.stop, stop, ctx);
    const heading = bearing(prev.stop, stop);
    if (booked) {
      const depart = toUtc(booked.departDate, booked.departMin, booked.fromTz);
      const arrive = toUtc(booked.arriveDate, booked.arriveMin, booked.toTz);
      missed = Math.max(0, Math.round((prev.endAt - depart) / MIN));
      leg = {
        mode: booked.mode, about: false, meters, heading,
        minutes: Math.round((arrive - depart) / MIN),
        leaveAt: depart, arriveAt: arrive,
        wait: Math.max(0, Math.round((depart - prev.endAt) / MIN)), transport: booked
      };
      arriveAt = Math.max(arrive, prev.endAt);
    } else {
      arriveAt = prev.endAt + minutes * MIN;
      leg = { mode, about: true, meters, heading, minutes, leaveAt: prev.endAt, arriveAt, wait: 0, transport: null };
    }
  } else {
    arriveAt = toUtc(day.date, day.startMin, stop.tz);
    if (stop.fixedAt !== null) arriveAt = toUtc(day.date, stop.fixedAt, stop.tz);
  }

  // Past midnight on a day that ran over, nobody waits until the next lunch.
  const ranOver = localDate(arriveAt, stop.tz) > day.date;
  const waitFor = (open: number) => (arriveAt < open && !(ranOver && open - arriveAt > 6 * 60 * MIN) ? open : arriveAt);
  let startAt = arriveAt;
  let problem: Problem | null = missed ? { kind: 'missed', stopId: stop.id, by: missed } : null;
  let mealOff = false;
  if (stop.fixedAt !== null) {
    const fixed = toUtc(day.date, stop.fixedAt, stop.tz);
    const late = Math.round((arriveAt - fixed) / MIN);
    if (late > 0) problem ??= { kind: 'late', stopId: stop.id, by: late };
    startAt = Math.max(arriveAt, fixed);
  } else if (stop.meal) {
    const [from, to] = config.planning.meals[stop.meal as MealName];
    const open = hourOn(arriveAt, from, stop.tz);
    startAt = waitFor(open);
    mealOff = arriveAt > hourOn(arriveAt, to, stop.tz) || startAt < open;
  }
  if (stop.opens !== null) startAt = Math.max(startAt, waitFor(hourOn(arriveAt, stop.opens, stop.tz)));
  const endAt = startAt + stop.minutes * MIN;
  if (stop.closes !== null) {
    // "Closes 1:00 AM" belongs to the evening before.
    const past = stop.opens !== null && stop.closes <= stop.opens;
    const early = past && localMinutes(arriveAt, stop.tz) < stop.closes;
    const shut = hourOn(arriveAt, stop.closes + (past && !early ? 1440 : 0), stop.tz);
    const by = Math.round((endAt - shut) / MIN);
    if (by > 0) problem ??= { kind: 'closed', stopId: stop.id, by };
  }
  return { stop, leg, arriveAt, wait: Math.round((startAt - arriveAt) / MIN), startAt, endAt, problem, mealOff };
}

export function planDay(day: Day, stops: readonly Stop[], ctx: Context): DayPlan {
  const items: Timed[] = [];
  for (const stop of stops) items.push(advance(items.at(-1) ?? null, stop, day, ctx));

  const homeTz = items[0]?.stop.tz ?? 'UTC';
  const endTz = items.at(-1)?.stop.tz ?? homeTz;
  const dayStart = toUtc(day.date, day.startMin, homeTz);
  const startAt = items.length ? Math.min(dayStart, items[0]!.startAt) : dayStart;
  const endAt = items.at(-1)?.endAt ?? startAt;
  let limitAt = toUtc(day.date, day.endMin, endTz);
  // A booked night train or late flight is allowed to run past bedtime.
  const last = items.findLast((i) => i.leg?.transport);
  if (last?.leg && last.leg.arriveAt > limitAt)
    limitAt = Math.max(limitAt, items.slice(items.indexOf(last)).at(-1)!.endAt);

  const problems = items.flatMap((i) => (i.problem ? [i.problem] : []));
  const past = Math.round((endAt - limitAt) / MIN);
  if (past > 0) problems.push({ kind: 'over', by: past });
  const sum = (f: (i: Timed) => number) => items.reduce((n, i) => n + f(i), 0);
  return {
    day, items, startAt, endAt, limitAt, problems,
    over: Math.max(0, ...problems.map((p) => p.by)),
    works: problems.length === 0,
    walking: sum((i) => (i.leg?.mode === 'walk' ? i.leg.minutes : 0)),
    traveling: sum((i) => i.leg?.minutes ?? 0),
    visiting: sum((i) => i.stop.minutes),
    waiting: sum((i) => i.wait + (i.leg?.wait ?? 0))
  };
}

export function planOf(doc: TripDoc, dayId: string, ctx = contextOf(doc)): DayPlan | null {
  const day = doc.days.find((d) => d.id === dayId);
  return day ? planDay(day, stopsOf(doc, dayId), ctx) : null;
}

/** 0 for the day the plan belongs to, 1 for the day after, and so on. */
export function dayShift(utc: number, tz: string, date: string): number {
  const d = localDate(utc, tz);
  return d === date ? 0 : d === addDays(date, 1) ? 1 : d < date ? -1 : 2;
}
