import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { freshCopy, withPrivateParts } from '~/client/keep';
import { config } from '~/config';
import { stripName } from '~/lib/ribbon';
import { buildDoc } from '~/lib/trip/file';
import { planOf } from '~/lib/trip/schedule';
import { forReader } from '~/lib/trip/redact';
import { clockAt, toUtc } from '~/lib/trip/time';
import { aboard, leaveAt, nextIndex, stepOn } from '~/lib/trip/today';
import { sampleDoc, wholeSample } from '~/server/samples';

const load = (slug: string) => {
  let n = 0;
  return buildDoc(JSON.parse(readFileSync(`samples/${slug}.json`, 'utf8')), () => `x${n++}`);
};

describe('sample trips', () => {
  it('lists only files that exist', () => {
    const files = readdirSync('samples').map((f) => f.replace('.json', ''));
    for (const slug of config.samples) expect(files).toContain(slug);
  });
  it.each(config.samples)('%s: every day can be done', (slug) => {
    const doc = load(slug);
    for (const day of doc.days) {
      const plan = planOf(doc, day.id)!;
      if (process.env.SHOW)
        console.log(`${day.date} ${day.title}\n` + plan.items.map((i) => `  ${clockAt(i.startAt, i.stop.tz).padStart(8)}-${clockAt(i.endAt, i.stop.tz).padEnd(8)} ${i.leg ? `${i.leg.mode} ${i.leg.minutes}m ${Math.round(i.leg.meters / 100) / 10}km` : ''} w${i.wait + (i.leg?.wait ?? 0)} ${i.stop.name}${i.problem ? ' !!' + JSON.stringify(i.problem) : ''}${i.mealOff ? ' MEAL' : ''}`).join('\n'));
      expect({ day: day.date, problems: plan.problems }).toEqual({ day: day.date, problems: [] });
      expect(plan.items.filter((i) => i.mealOff).map((i) => i.stop.name)).toEqual([]);
    }
  });
});

describe('names on the small strips', () => {
  it.each(config.samples)('%s: every place has a name that fits', (slug) => {
    const doc = load(slug);
    const places = [...doc.stops, ...doc.ideas].filter((x) => x.kind !== 'stay' && x.kind !== 'food');
    expect(places.filter((s) => stripName(s).join(' ') !== (s.short || s.name)).map((s) => s.name)).toEqual([]);
  });
  it('never leaves words out of the middle', () => {
    expect(stripName({ name: 'Chapel of Bones' })).toEqual(['Chapel of', 'Bones']);
    expect(stripName({ name: 'Praça do Giraldo', short: 'Giraldo Square' })).toEqual(['Giraldo', 'Square']);
    expect(stripName({ name: 'Monumento a la Revolución' })).toEqual(['Monumento a', 'la Revoluc…']);
    expect(stripName({ name: 'The very long name of my own place' })).toEqual(['The very', 'long name…']);
    expect(stripName({ name: 'Hallgrímskirkja' })).toEqual(['Hallgrímskirkja']);
    expect(stripName({ name: 'Llanfairpwllgwyngyll' })).toEqual(['Llanfairpw…']);
  });
});

describe('Today in a sample', () => {
  it.each(config.samples)('%s: opens on a day of the trip and walks through the rest of it', (slug) => {
    const doc = load(slug);
    const { date, min } = doc.trip.moment!;
    const plan = planOf(doc, doc.days.find((d) => d.date === date)!.id)!;
    let now: number | null = toUtc(date, min, plan.items[0]!.stop.tz);
    const seen = [nextIndex(plan.items, now)];
    expect(seen[0]).toBeGreaterThan(0);
    while ((now = stepOn(plan.items, now)) !== null) {
      const i = nextIndex(plan.items, now);
      seen.push(i);
      if (plan.items[i]) expect(now).toBeLessThan(leaveAt(plan.items[i]!));
    }
    expect(seen).toEqual(Array.from({ length: plan.items.length - seen[0]! + 1 }, (_, i) => seen[0]! + i));
  });
  it('knows that you are on the train', () => {
    const doc = load('portugal');
    const plan = planOf(doc, doc.days.find((d) => d.date === '2026-05-11')!.id)!;
    const next = plan.items[nextIndex(plan.items, toUtc('2026-05-11', 690, 'Europe/Lisbon'))]!;
    expect(next.stop.name).toBe('Pinhão station');
    expect(aboard(next, toUtc('2026-05-11', 690, 'Europe/Lisbon'))?.name).toBe('Douro line to Pinhão');
    expect(aboard(next, toUtc('2026-05-11', 540, 'Europe/Lisbon'))).toBeNull();
  });
});

describe('keeping a sample', () => {
  it.each(config.samples)('%s: the copy has the private parts and the page does not', (slug) => {
    const page = sampleDoc(slug)!;
    expect([page.packing, page.expenses, page.trip.rates]).toEqual([[], [], {}]);
    const copy = freshCopy(withPrivateParts(page, wholeSample(slug)!));
    const whole = freshCopy(wholeSample(slug)!);
    const plain = (d: typeof copy) => JSON.parse(JSON.stringify(d).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'id')) as unknown;
    expect(plain(copy)).toEqual(plain(whole));
    expect(JSON.stringify(forReader(copy))).not.toContain(copy.packing[0]!.text);
  });
  it('has things to pack and expenses worth looking at', () => {
    const doc = wholeSample('portugal')!;
    expect(doc.packing).toHaveLength(10);
    expect(doc.packing.every((p) => p.travelerId)).toBe(true);
    expect(doc.expenses).toHaveLength(8);
    expect(doc.expenses.every((e) => e.currency === 'EUR')).toBe(true);
    expect(doc.trip.rates.EUR).toBeTruthy();
  });
  it('says once that places are made up, and never in a name', () => {
    for (const slug of config.samples) {
      const text = readFileSync(`samples/${slug}.json`, 'utf8');
      expect(text).not.toMatch(/fictional/i);
      expect(load(slug).trip.finePrint).toMatch(/made up/);
    }
  });
});
