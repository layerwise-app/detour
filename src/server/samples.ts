import { config } from '~/config';
import { buildDoc } from '~/lib/trip/file';
import { forReader } from '~/lib/trip/redact';
import type { TripDoc } from '~/lib/trip/types';

const files = import.meta.glob<{ default: unknown }>('../../samples/*.json', { eager: true });

/** A sample trip with steady IDs, so links and drafts survive a reload. It still has the private parts. */
export function wholeSample(slug: string): TripDoc | null {
  if (!(config.samples as readonly string[]).includes(slug)) return null;
  const file = files[`../../samples/${slug}.json`];
  if (!file) return null;
  let n = 0;
  return buildDoc(file.default, () => `${slug}-${(n++).toString(36)}`);
}

/** What a page may show of it: the same as a reader link. */
export function sampleDoc(slug: string): TripDoc | null {
  const doc = wholeSample(slug);
  return doc && forReader(doc);
}
