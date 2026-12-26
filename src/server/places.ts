import { eq, sql } from 'drizzle-orm';
import { config } from '~/config';
import { placeSearch, throttle, type FoundPlace } from '~/db/schema';
import { cleanLine } from '~/lib/trip/clean';
import { AppError, type Ctx } from './context';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Claims the next free slot, shared by everyone using this copy of the app. */
export async function claimSlot(ctx: Pick<Ctx, 'db'>, key: string, gapMs: number, now = Date.now()): Promise<boolean> {
  const rows = await ctx.db.insert(throttle).values({ key, nextAt: now + gapMs })
    .onConflictDoUpdate({ target: throttle.key, set: { nextAt: now + gapMs }, setWhere: sql`${throttle.nextAt} <= ${now}` })
    .returning({ key: throttle.key });
  return rows.length > 0;
}

/** Asks OpenStreetMap's Nominatim once per question, at most once a second for the whole app. */
export async function findPlaces(ctx: Ctx, input: { query: string }): Promise<FoundPlace[]> {
  const query = cleanLine(input.query, 120).toLowerCase();
  if (query.length < 2) throw new AppError('invalid', 'Type at least 2 letters, then press Search.');
  const [stored] = await ctx.db.select().from(placeSearch).where(eq(placeSearch.query, query));
  if (stored && stored.at > ctx.now - config.places.keepResultsDays * 86400000) return stored.results;

  const gap = config.places.secondsBetweenRequests * 1000 + 50;
  let free = false;
  for (let i = 0; i < 5 && !(free = await claimSlot(ctx, 'places', gap)); i++) await sleep(gap / 2 + i * 150);
  if (!free) throw new AppError('busy', 'Many people are searching right now. Try again in a few seconds.');

  const url = `${config.places.endpoint}?${new URLSearchParams({ q: query, format: 'jsonv2', limit: '6', 'accept-language': 'en' })}`;
  let rows: { name?: string; display_name?: string; lat?: string; lon?: string }[];
  try {
    const response = await ctx.fetch(url, { headers: { 'user-agent': config.places.appName }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(String(response.status));
    rows = await response.json();
  } catch {
    throw new AppError('busy', 'The place search is not answering. Tap the map or paste a map link instead.');
  }
  const results = rows.flatMap((r) => {
    const [lat, lng] = [Number(r.lat), Number(r.lon)];
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    const address = cleanLine(r.display_name, 240);
    return [{ name: cleanLine(r.name, 120) || address.split(',')[0]!, address, lat, lng }];
  });
  await ctx.db.insert(placeSearch).values({ query, results, at: ctx.now })
    .onConflictDoUpdate({ target: placeSearch.query, set: { results, at: ctx.now } });
  return results;
}
