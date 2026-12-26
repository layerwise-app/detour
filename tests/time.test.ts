import { describe, expect, it } from 'vitest';
import { copyDayOps } from '~/lib/trip/edit';
import { applyOp } from '~/lib/trip/ops';
import { calendarFile } from '~/lib/trip/calendar';
import { dayShift, planOf } from '~/lib/trip/schedule';
import { clockAt, dateRange, longDate, parseClock, toUtc } from '~/lib/trip/time';
import type { Transport } from '~/lib/trip/types';
import { day, stop, trip } from './helpers';

const ride = (over: Partial<Transport>): Transport => ({
  id: 'r', mode: 'train', name: 'Ride', fromName: '', fromTz: 'UTC', departDate: '2026-05-12', departMin: 0, toName: '', toTz: 'UTC', arriveDate: '2026-05-12', arriveMin: 0, booking: '', note: '', notePrivate: false, ...over
});

describe('clocks', () => {
  it('a train over a border shows each end on its own clock', () => {
    // Badajoz is 1 hour ahead of Elvas, 15 km away.
    const doc = trip('t', {
      transports: [ride({ fromTz: 'Europe/Lisbon', departMin: 600, toTz: 'Europe/Madrid', arriveMin: 680 })],
      stops: [stop('d1', 0, { name: 'Elvas', lat: 38.88, lng: -7.163, minutes: 30, kind: 'station' }), stop('d1', 1, { name: 'Badajoz', lat: 38.891, lng: -6.981, transportId: 'r' })]
    });
    const [, b] = planOf(doc, 'd1')!.items;
    expect(b!.leg!.minutes).toBe(20);
    expect(b!.stop.tz).toBe('Europe/Madrid');
    expect(clockAt(b!.startAt, b!.stop.tz)).toBe('11:20 AM');
  });
  it('a flight over midnight lands the next day and does not break the evening before', () => {
    const doc = trip('t', {
      transports: [ride({ mode: 'flight', fromTz: 'America/New_York', departMin: 1290, toTz: 'Europe/Lisbon', arriveDate: '2026-05-13', arriveMin: 565 })],
      stops: [stop('d1', 0, { lat: 40.6413, lng: -73.7781, minutes: 90, fixedAt: 1170 }), stop('d1', 1, { lat: 38.7742, lng: -9.1342, minutes: 30, transportId: 'r' })]
    });
    const plan = planOf(doc, 'd1')!;
    const land = plan.items[1]!;
    expect(land.leg!.minutes).toBe(415);
    expect(dayShift(land.startAt, land.stop.tz, '2026-05-12')).toBe(1);
    expect(clockAt(land.startAt, land.stop.tz)).toBe('9:25 AM');
    expect(plan.works).toBe(true);
  });
  it('a missed departure is a problem, not a silent shift', () => {
    const doc = trip('t', { transports: [ride({ fromTz: 'Europe/Lisbon', toTz: 'Europe/Lisbon', departMin: 600, arriveMin: 700 })], stops: [stop('d1', 0, { lat: 38.7, lng: -9.1, minutes: 90 }), stop('d1', 1, { lat: 41, lng: -8.6, transportId: 'r' })] });
    expect(planOf(doc, 'd1')!.problems[0]).toMatchObject({ kind: 'missed', by: 30 });
  });
  it('clock changes: 23 and 25 hours between 2 midnights', () => {
    const h = (a: string, b: string, tz: string) => (toUtc(b, 0, tz) - toUtc(a, 0, tz)) / 3600000;
    expect(h('2026-03-29', '2026-03-30', 'Europe/Lisbon')).toBe(23);
    expect(h('2026-10-25', '2026-10-26', 'Europe/Lisbon')).toBe(25);
    expect(h('2026-10-25', '2026-10-26', 'Atlantic/Reykjavik')).toBe(24);
    expect(h('2026-04-05', '2026-04-06', 'America/Mexico_City')).toBe(24);
  });
  it('clock changes: a skipped time moves on, a repeated one is the first', () => {
    expect(clockAt(toUtc('2026-03-29', 90, 'Europe/Lisbon'), 'Europe/Lisbon')).toBe('2:30 AM');
    expect(new Date(toUtc('2026-10-25', 90, 'Europe/Lisbon')).toISOString()).toBe('2026-10-25T00:30:00.000Z');
  });
  it('a night out across the spring change is 1 hour shorter on the clock', () => {
    const doc = trip('t', { days: [day('d1', '2026-03-28', { endMin: 1680 })], stops: [stop('d1', 0, { lat: 38.71, lng: -9.14, minutes: 240, fixedAt: 1380 })] });
    const [i] = planOf(doc, 'd1')!.items;
    expect(clockAt(i!.endAt, i!.stop.tz)).toBe('4:00 AM');
  });
  it('a bar that closes after midnight is open at 11 PM', () => {
    const bar = (fixedAt: number) => planOf(trip('t', { days: [day('d1', '2026-05-12', { endMin: 1620 })], stops: [stop('d1', 0, { lat: 38.71, lng: -9.14, minutes: 90, fixedAt, opens: 1080, closes: 60 })] }), 'd1')!.problems;
    expect(bar(1380)).toEqual([]);
    expect(bar(1425)[0]).toMatchObject({ kind: 'closed', by: 15 });
  });
  it('reads and writes American clocks and dates', () => {
    expect(['9:40 AM', '12:05 am', '12 PM', '14:05', '25:00', 'soon'].map(parseClock)).toEqual([580, 5, 720, 845, null, null]);
    expect(longDate('2026-05-14')).toBe('May 14, 2026');
    expect(dateRange('2026-05-09', '2026-05-17')).toBe('May 9 to 17, 2026');
  });
});

describe('days', () => {
  it('copies a day with new IDs and leaves booked rides behind', () => {
    const doc = trip('t', { transports: [ride({})], stops: [stop('d1', 0, { id: 'a', lat: 38.7, lng: -9.1 }), stop('d1', 1, { id: 'b', lat: 38.71, lng: -9.1, transportId: 'r' })] });
    let n = 0;
    const next = copyDayOps(doc, 'd1', '2026-05-20', () => `new${n++}`).reduce((d, op) => applyOp(d, op, { id: 'ana', role: 'planner' }), doc);
    expect(next.stops).toHaveLength(4);
    expect(new Set(next.stops.map((s) => s.id)).size).toBe(4);
    expect(next.stops.filter((s) => s.transportId)).toHaveLength(1);
  });
  it('swaps 2 days by date, so stops stay with their day', () => {
    const doc = applyOp(trip(), { t: 'swap', a: 'd1', b: 'd2' }, { id: 'ana', role: 'planner' });
    expect(doc.days.map((d) => d.date)).toEqual(['2026-05-13', '2026-05-12']);
    expect(() => applyOp(trip(), { t: 'swap', a: 'd1', b: 'd2' }, { id: 'ben', role: 'traveler' })).toThrow(/Only a planner/);
  });
  it('writes a calendar with instants, escapes, and folded lines', () => {
    const doc = trip('t', { stops: [stop('d1', 0, { name: 'Fado; maybe, late', lat: 38.7, lng: -9.1, note: `Line 1\nEND:VCALENDAR ${'ã'.repeat(80)}` })] });
    const ics = calendarFile(doc, 0);
    expect(ics).toContain('DTSTART:20260512T080000Z');
    expect(ics).toContain('SUMMARY:Fado\\; maybe\\, late');
    expect(ics.match(/^END:VCALENDAR/gm)).toHaveLength(1);
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
