import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { config } from '~/config';
import { buildDoc } from '~/lib/trip/file';
import { planOf } from '~/lib/trip/schedule';
import { clockAt } from '~/lib/trip/time';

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
