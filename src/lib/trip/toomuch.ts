import { config } from '~/config';
import { duration, longDate, weekday } from './time';
import { contextOf, planDay, planOf, stopsOf, type DayPlan } from './schedule';
import { orderDay } from './order';
import type { Stop, TripDoc } from './types';

/**
 * What to do when a day does not fit. Plain rules: price every stop in
 * minutes, try each kind of change on a copy of the day, and offer the 2 that
 * help most. A starred place is never offered up for moving or dropping.
 */
export type OfferChange =
  | { type: 'order'; stopIds: string[] }
  | { type: 'move'; stopId: string; dayId: string }
  | { type: 'drop'; stopId: string }
  | { type: 'shorten'; stopId: string; minutes: number }
  | { type: 'start'; startMin: number }
  | { type: 'ride'; stopId: string; mode: 'transit' | 'car' };

export type Offer = {
  title: string;
  detail: string;
  /** Minutes the day still does not fit after this change. */
  leftOver: number;
  change: OfferChange;
};

export type Verdict = {
  over: number;
  /** The place that costs the most, with the way there and the detour counted in. */
  costliest: { stop: Stop; visit: number; detour: number } | null;
  reasons: string[];
  offers: Offer[];
};

const badness = (p: DayPlan) => p.problems.reduce((n, x) => n + x.by, 0);

export function priceOf(doc: TripDoc, plan: DayPlan, stopId: string) {
  const ctx = contextOf(doc);
  const stops = plan.items.map((i) => i.stop);
  const stop = stops.find((s) => s.id === stopId)!;
  const without = planDay(plan.day, stops.filter((s) => s.id !== stopId), ctx);
  return { stop, visit: stop.minutes, detour: Math.max(0, plan.traveling - without.traveling) };
}

export function tooMuch(doc: TripDoc, dayId: string): Verdict | null {
  const plan = planOf(doc, dayId);
  if (!plan || plan.works) return null;
  const ctx = contextOf(doc);
  const { day } = plan;
  const stops = plan.items.map((i) => i.stop);
  const starred = new Set(doc.stars.map((s) => s.targetId));
  const name = (id: string) => stops.find((s) => s.id === id)?.name ?? 'a stop';
  const booked = (s: Stop, i: number) =>
    Boolean(s.transportId || stops[i + 1]?.transportId || s.kind === 'stay' || s.kind === 'station');

  const reasons = plan.problems.map((p) =>
    p.kind === 'over' ? `The day ends ${duration(p.by)} after everyone wants to be done.`
    : p.kind === 'late' ? `You get to ${name(p.stopId)} ${duration(p.by)} after its fixed time.`
    : p.kind === 'missed' ? `The ride to ${name(p.stopId)} leaves ${duration(p.by)} before you reach it.`
    : `${name(p.stopId)} closes ${duration(p.by)} before you would be done there.`
  );

  const prices = stops
    .filter((s, i) => !booked(s, i))
    .map((s) => priceOf(doc, plan, s.id))
    .sort((a, b) => b.visit + b.detour - (a.visit + a.detour));

  type Candidate = Offer & { rank: number; about: string };
  const candidates: Candidate[] = [];
  const now = badness(plan);
  const tryChange = (
    changed: Stop[], change: OfferChange, about: string, pain: number,
    text: (left: number) => { title: string; detail: string }, startMin = day.startMin
  ) => {
    const after = planDay({ ...day, startMin }, changed, ctx);
    const saved = now - badness(after);
    if (saved < 10) return;
    candidates.push({
      ...text(after.over), leftOver: after.over, change, about,
      rank: (after.works ? 1000 : 0) + Math.min(saved, now) - pain
    });
  };
  const ending = (left: number) => (left ? `Still ${duration(left)} too long.` : 'Then the day fits.');

  const ordered = orderDay(day, stops, ctx);
  if (ordered.some((s, i) => s !== stops[i]))
    tryChange(ordered, { type: 'order', stopIds: ordered.map((s) => s.id) }, 'order', 0, (left) => ({
      title: 'Put the day in a shorter order',
      detail: `Same places, less back and forth. ${ending(left)}`
    }));

  for (const { stop, visit, detour } of prices) {
    if (!starred.has(stop.id) && stop.fixedAt === null) {
      const rest = stops.filter((s) => s.id !== stop.id);
      const cost = duration(visit + detour);
      const mealPain = stop.meal ? 60 : 0;
      const other = bestDayFor(doc, stop, dayId);
      if (other)
        tryChange(rest, { type: 'move', stopId: stop.id, dayId: other.dayId }, `out:${stop.id}`, 20 + mealPain, (left) => ({
          title: `Move ${stop.name} to ${other.label}`,
          detail: `Frees ${cost} here, and that day still fits. ${ending(left)}`
        }));
      tryChange(rest, { type: 'drop', stopId: stop.id }, `out:${stop.id}`, 60 + mealPain, (left) => ({
        title: `Put ${stop.name} back with the ideas`,
        detail: `Frees ${cost}. Nobody starred it. ${ending(left)}`
      }));
    }
    if (!stop.meal && stop.minutes >= 60) {
      const need = Math.ceil(now / 5) * 5;
      const floor = Math.max(config.planning.shortestVisit, Math.ceil(stop.minutes / 2 / 5) * 5);
      const minutes = Math.max(floor, stop.minutes - need);
      tryChange(
        stops.map((s) => (s.id === stop.id ? { ...s, minutes } : s)),
        { type: 'shorten', stopId: stop.id, minutes }, `short:${stop.id}`, 45,
        (left) => ({
          title: `Give ${stop.name} ${duration(minutes)} instead of ${duration(stop.minutes)}`,
          detail: ending(left)
        })
      );
    }
  }

  for (const item of plan.items) {
    if (item.leg?.mode === 'walk' && item.leg.minutes >= 25 && item.stop.travelMinutes === null) {
      const mode = ctx.mode === 'car' ? 'car' : 'transit';
      tryChange(
        stops.map((s) => (s.id === item.stop.id ? { ...s, mode } : s)),
        { type: 'ride', stopId: item.stop.id, mode }, `ride:${item.stop.id}`, 15,
        (left) => ({
          title: `${mode === 'car' ? 'Drive' : 'Ride'} to ${item.stop.name} instead of walking`,
          detail: `The walk alone is about ${duration(item.leg!.minutes)}. ${ending(left)}`
        })
      );
    }
  }

  const earliest = 7 * 60;
  if (stops[0]?.fixedAt === null && day.startMin > earliest) {
    const startMin = Math.max(earliest, day.startMin - Math.ceil(plan.over / 15) * 15);
    tryChange(stops, { type: 'start', startMin }, 'start', 50, (left) => ({
      title: `Start ${duration(day.startMin - startMin)} earlier`,
      detail: `Somebody has to like mornings. ${ending(left)}`
    }), startMin);
  }

  candidates.sort((a, b) => b.rank - a.rank || a.leftOver - b.leftOver);
  const offers: Offer[] = [];
  const used = new Set<string>();
  const kinds = new Set<string>();
  // 2 offers that differ in kind; fall back to a second of the same kind.
  for (const strict of [true, false])
    for (const { rank: _rank, about, ...offer } of candidates) {
      if (offers.length === 2) break;
      const kind = about.split(':')[0]!;
      if (used.has(about) || (strict && kinds.has(kind))) continue;
      used.add(about);
      kinds.add(kind);
      offers.push(offer);
    }
  return { over: plan.over, costliest: prices[0] ?? null, reasons, offers };
}

/** The day that takes this stop with the least extra travel and still works. */
function bestDayFor(doc: TripDoc, stop: Stop, notDay: string) {
  const ctx = contextOf(doc);
  let best: { dayId: string; label: string; extra: number } | null = null;
  for (const day of doc.days) {
    if (day.id === notDay) continue;
    const stops = stopsOf(doc, day.id);
    const before = planDay(day, stops, ctx);
    if (!before.works) continue;
    for (let i = 0; i <= stops.length; i++) {
      if (stops[i]?.transportId) continue;
      const after = planDay(day, [...stops.slice(0, i), stop, ...stops.slice(i)], ctx);
      const extra = after.traveling - before.traveling;
      if (after.works && extra <= 60 && (!best || extra < best.extra))
        best = { dayId: day.id, extra, label: `${weekday(day.date)}, ${longDate(day.date).split(',')[0]}` };
    }
  }
  return best;
}

/** Where a stop slots into a day with the least damage. Returns an index. */
export function bestSlot(doc: TripDoc, dayId: string, stop: Stop): number {
  const day = doc.days.find((d) => d.id === dayId);
  if (!day) return 0;
  const ctx = contextOf(doc);
  const stops = stopsOf(doc, dayId).filter((s) => s.id !== stop.id);
  let best = { index: stops.length, cost: Infinity };
  for (let i = 0; i <= stops.length; i++) {
    if (stops[i]?.transportId) continue;
    const plan = planDay(day, [...stops.slice(0, i), stop, ...stops.slice(i)], ctx);
    const cost =
      plan.traveling + plan.waiting * 0.4 + badness(plan) * 10 + plan.items.filter((t) => t.mealOff).length * 300;
    if (cost < best.cost - 0.01) best = { index: i, cost };
  }
  return best.index;
}
