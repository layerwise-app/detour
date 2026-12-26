import { describe, expect, it } from 'vitest';
import { offerOps, placeOps, tidyOps } from '~/lib/trip/edit';
import { applyOp, type Op } from '~/lib/trip/ops';
import { orderDay } from '~/lib/trip/order';
import { contextOf, planOf, stopsOf } from '~/lib/trip/schedule';
import { tooMuch } from '~/lib/trip/toomuch';
import type { TripDoc } from '~/lib/trip/types';
import { north, stop, trip } from './helpers';

const act = (doc: TripDoc, ops: Op[], id = 'ana') => ops.reduce((d, op) => applyOp(d, op, { id, role: 'planner' }), doc);
const names = (doc: TripDoc, d = 'd1') => stopsOf(doc, d).map((s) => s.name);

describe('order of a day', () => {
  it('finds the shortest walk', () => {
    const doc = trip('t', { stops: [0, 3, 1, 4, 2].map((i, pos) => stop('d1', pos, { name: `N${i}`, ...north(i), minutes: 30 })) });
    const tidy = act(doc, tidyOps(doc, 'd1'));
    expect([names(tidy).join(), names(tidy).toReversed().join()]).toContain('N0,N1,N2,N3,N4');
  });
  it('keeps fixed times and never arrives late for them', () => {
    const doc = trip('t', { stops: [
      stop('d1', 0, { name: 'Far', ...north(6), minutes: 60 }), stop('d1', 1, { name: 'Near', ...north(1), minutes: 60 }),
      stop('d1', 2, { name: 'Ticket', ...north(5), minutes: 60, fixedAt: 11 * 60 }), stop('d1', 3, { name: 'Next', ...north(2), minutes: 60 })
    ] });
    const tidy = act(doc, tidyOps(doc, 'd1'));
    const plan = planOf(tidy, 'd1')!;
    expect(plan.works).toBe(true);
    const ticket = plan.items.find((i) => i.stop.name === 'Ticket')!;
    expect(new Date(ticket.startAt).toISOString()).toBe('2026-05-12T10:00:00.000Z');
  });
  it('keeps meals at meal times even when they are a detour', () => {
    const doc = trip('t', { stops: [
      stop('d1', 0, { name: 'Lunch', ...north(0), minutes: 60, meal: 'lunch', kind: 'food' }), stop('d1', 1, { name: 'A', ...north(1), minutes: 90 }),
      stop('d1', 2, { name: 'B', ...north(2), minutes: 90 }), stop('d1', 3, { name: 'C', ...north(3), minutes: 90 }),
      stop('d1', 4, { name: 'Dinner', ...north(1), minutes: 90, meal: 'dinner', kind: 'food' })
    ] });
    const plan = planOf(act(doc, tidyOps(doc, 'd1')), 'd1')!;
    expect(plan.items.filter((i) => i.mealOff)).toEqual([]);
    expect(plan.items.at(-1)!.stop.name).toBe('Dinner');
    expect(plan.waiting).toBeLessThan(300);
  });
  it('never moves a booked ride or the stop it leaves from', () => {
    const doc = trip('t', {
      transports: [{ id: 'r', mode: 'train', name: 'Train', fromName: '', fromTz: 'Europe/Lisbon', departDate: '2026-05-12', departMin: 660, toName: '', toTz: 'Europe/Lisbon', arriveDate: '2026-05-12', arriveMin: 780, booking: '', note: '', notePrivate: false }],
      stops: [stop('d1', 0, { name: 'Breakfast', ...north(3), minutes: 30 }), stop('d1', 1, { name: 'Station', ...north(4), kind: 'station', minutes: 10 }),
        stop('d1', 2, { name: 'Porto', lat: 41.1456, lng: -8.6109, kind: 'station', minutes: 10, transportId: 'r' }), stop('d1', 3, { name: 'X', lat: 41.15, lng: -8.61 }), stop('d1', 4, { name: 'Y', lat: 41.146, lng: -8.611 })]
    });
    const order = orderDay(doc.days[0]!, stopsOf(doc, 'd1'), contextOf(doc)).map((s) => s.name);
    expect(order.slice(0, 3)).toEqual(['Breakfast', 'Station', 'Porto']);
  });
  it('never makes a day worse', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 40; k++) {
      const doc = trip('t', { stops: Array.from({ length: 7 }, (_, i) => stop('d1', i, { lat: 38.7 + rnd() * 0.04, lng: -9.18 + rnd() * 0.05, minutes: 30 + Math.floor(rnd() * 60), fixedAt: i === 3 ? 900 : null, meal: i === 5 ? 'lunch' : null })) });
      const before = planOf(doc, 'd1')!;
      const after = planOf(act(doc, tidyOps(doc, 'd1')), 'd1')!;
      expect(after.items).toHaveLength(7);
      expect(after.over).toBeLessThanOrEqual(before.over);
    }
  });
});

describe('too much', () => {
  const full = () => trip('t', { stops: Array.from({ length: 8 }, (_, i) => stop('d1', i, { id: `s${i}`, name: `S${i}`, ...north((i * 3) % 8), minutes: i === 2 ? 180 : 100 })) });
  it('is quiet when the day works', () => {
    expect(tooMuch(trip('t', { stops: [stop('d1', 0, north(0))] }), 'd1')).toBeNull();
  });
  it('answers fast enough to follow a finger', () => {
    const doc = full();
    tooMuch(doc, 'd1');
    const start = performance.now();
    for (let i = 0; i < 5; i++) tooMuch(doc, 'd1');
    expect((performance.now() - start) / 5).toBeLessThan(120);
  });
  it('names the costliest stop and offers exactly 2 changes that help', () => {
    const doc = full();
    const v = tooMuch(doc, 'd1')!;
    expect(v.over).toBeGreaterThan(0);
    expect(v.costliest!.stop.name).toBe('S2');
    expect(v.offers).toHaveLength(2);
    for (const o of v.offers) {
      const after = planOf(act(doc, offerOps(doc, 'd1', o.change)), 'd1')!;
      expect(after.over).toBe(o.leftOver);
      expect(after.over).toBeLessThan(v.over);
    }
  });
  it('says so when a fixed time cannot be reached', () => {
    const doc = trip('t', { stops: [stop('d1', 0, { ...north(0), minutes: 180 }), stop('d1', 1, { name: 'Tour', ...north(1), fixedAt: 600 })] });
    const v = tooMuch(doc, 'd1')!;
    expect(v.reasons[0]).toMatch(/after its fixed time/);
    expect(v.offers.length).toBeGreaterThan(0);
  });
  it('does not wait for the next evening when a day runs past midnight', () => {
    const doc = trip('t', { stops: [stop('d1', 0, { ...north(0), minutes: 16 * 60 }), stop('d1', 1, { ...north(1), minutes: 60, meal: 'dinner' })] });
    const plan = planOf(doc, 'd1')!;
    expect(plan.over).toBeLessThan(6 * 60);
    expect(plan.items[1]!.wait).toBe(0);
    expect(plan.items[1]!.mealOff).toBe(true);
  });
  it('says so when a place closes too early', () => {
    const doc = trip('t', { stops: [stop('d1', 0, { ...north(0), minutes: 300 }), stop('d1', 1, { name: 'Museum', ...north(1), closes: 14 * 60 })] });
    expect(tooMuch(doc, 'd1')!.reasons[0]).toMatch(/Museum closes/);
  });
  it('only moves a stop to a day that still works', () => {
    const doc = full();
    for (const o of tooMuch(doc, 'd1')!.offers)
      if (o.change.type === 'move') expect(planOf(act(doc, offerOps(doc, 'd1', o.change)), o.change.dayId)!.works).toBe(true);
  });
});

describe('stars', () => {
  const doc = trip('t', { stops: Array.from({ length: 8 }, (_, i) => stop('d1', i, { id: `s${i}`, name: `S${i}`, ...north((i * 3) % 8), minutes: i === 2 ? 180 : 100 })), stars: [{ id: 'ben', travelerId: 'ben', targetId: 's2' }] });
  it('are never moved or dropped by an offer', () => {
    for (const starred of doc.stops) {
      const d = { ...doc, stars: [{ id: 'ben', travelerId: 'ben', targetId: starred.id }] };
      for (const { change } of tooMuch(d, 'd1')!.offers) if (change.type === 'drop' || change.type === 'move') expect(change.stopId).not.toBe(starred.id);
    }
  });
  it('stop every silent way out', () => {
    const tries: Op[] = [{ t: 'unplace', id: 's2', status: 'dropped', reason: '' }, { t: 'unplace', id: 's2', status: 'waiting', reason: '' }, { t: 'remove', entity: 'day', id: 'd1' }];
    for (const op of tries) expect(() => act(doc, [op])).toThrow(/starred by Ben/);
    const idea = act({ ...doc, stars: [] }, [{ t: 'unplace', id: 's2', status: 'waiting', reason: '' }, ]);
    const starred = applyOp(idea, { t: 'star', targetId: 's2' }, { id: 'ben', role: 'traveler' });
    expect(() => act(starred, [{ t: 'remove', entity: 'idea', id: 's2' }])).toThrow(/Ask first/);
  });
  it('are only given up by their owner', () => {
    const asked = act(doc, [{ t: 'askDrop', id: 's2' }]);
    expect(asked.stops.some((s) => s.id === 's2')).toBe(true);
    expect(() => act(asked, [{ t: 'answerDrop', id: 's2', drop: true }])).toThrow(/Only the person/);
    const kept = act(asked, [{ t: 'answerDrop', id: 's2', drop: false }], 'ben');
    expect(kept.stops.find((s) => s.id === 's2')!.dropAskedBy).toBeNull();
    const gone = act(asked, [{ t: 'answerDrop', id: 's2', drop: true }], 'ben');
    expect(gone.ideas.find((i) => i.id === 's2')).toMatchObject({ status: 'dropped', droppedBy: 'ana' });
    expect(gone.stars).toEqual([]);
  });
  it('need everyone who starred the same place', () => {
    const both = { ...doc, stars: [...doc.stars, { id: 'cleo', travelerId: 'cleo', targetId: 's2' }] };
    const asked = act(both, [{ t: 'askDrop', id: 's2' }]);
    const one = act(asked, [{ t: 'answerDrop', id: 's2', drop: true }], 'ben');
    expect(one.stops.some((s) => s.id === 's2')).toBe(true);
    expect(act(one, [{ t: 'answerDrop', id: 's2', drop: true }], 'cleo').stops.some((s) => s.id === 's2')).toBe(false);
  });
  it('come 1 to a person', () => {
    const moved = applyOp(doc, { t: 'star', targetId: 's4' }, { id: 'ben', role: 'traveler' });
    expect(moved.stars).toEqual([{ id: 'ben', travelerId: 'ben', targetId: 's4' }]);
  });
});

describe('placing', () => {
  it('fits an idea between its neighbors and changes nothing else', () => {
    const d = trip('t', { stops: [stop('d1', 0, { name: 'A', ...north(0) }), stop('d1', 1, { name: 'C', ...north(4) })] });
    const idea = applyOp(d, { t: 'add', entity: 'idea', item: { id: 'b', name: 'B', kind: 'sight', ...north(2), tz: 'Europe/Lisbon', address: '', minutes: 60, opens: null, closes: null, meal: null, note: '', notePrivate: false, addedBy: null, status: 'waiting', dayId: null, reason: '', droppedBy: null } }, { id: 'ben', role: 'traveler' });
    const ops = placeOps(idea, 'b', 'd1');
    expect(ops).toHaveLength(1);
    expect(names(act(idea, ops))).toEqual(['A', 'B', 'C']);
  });
});
