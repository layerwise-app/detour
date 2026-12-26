import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/d1';
import { zoneAt } from '~/lib/trip/edit';
import { asStop } from '~/lib/trip/ops';
import { emptyDoc, type Day, type Place, type Stop, type Traveler, type TripDoc } from '~/lib/trip/types';
import * as t from '~/db/schema';
import type { Ctx } from '~/server/context';

/** The real migrations on a real SQLite database, behind the calls D1 offers. */
export function testDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const dir of readdirSync('drizzle').sort()) {
    let text: string;
    try {
      text = readFileSync(`drizzle/${dir}/migration.sql`, 'utf8');
    } catch {
      continue;
    }
    for (const statement of text.split('--> statement-breakpoint')) if (statement.trim()) sqlite.exec(statement);
  }
  const statement = (sql: string, params: unknown[] = []) => {
    const run = (raw: boolean) => {
      const s = sqlite.prepare(sql);
      s.setReturnArrays(raw);
      const args = params.map((p) => (typeof p === 'boolean' ? Number(p) : p)) as never[];
      if (s.columns().length) return { results: s.all(...args) as unknown[], meta: {} };
      return { results: [], meta: s.run(...args) };
    };
    return {
      bind: (...next: unknown[]) => statement(sql, next),
      all: async () => ({ success: true, ...run(false) }),
      run: async () => ({ success: true, ...run(false) }),
      raw: async () => run(true).results,
      exec: () => ({ success: true, ...run(false) })
    };
  };
  const d1 = {
    prepare: (sql: string) => statement(sql),
    batch: async (list: { exec: () => unknown }[]) => {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const out = list.map((s) => s.exec());
        sqlite.exec('COMMIT');
        return out;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    }
  };
  return { db: drizzle(d1 as never) as unknown as Ctx['db'], sqlite };
}

export type Mail = { to: string; subject: string; html: string; text: string };

export function world(now = Date.parse('2026-05-01T10:00:00Z')) {
  const { db, sqlite } = testDb();
  const mails: Mail[] = [];
  const codes: { email: string; type: string }[] = [];
  const files = new Map<string, ArrayBuffer>();
  const state = { now, mailWorks: true, asked: [] as string[] };
  const ctx = (id: string | null, emailVerified = true): Ctx => ({
    db, now: state.now, origin: 'https://detour.test',
    user: id ? { id, name: id[0]!.toUpperCase() + id.slice(1), email: `${id}@example.com`, emailVerified } : null,
    sendEmail: async (mail) => {
      if (!state.mailWorks) return { ok: false, code: 'send_failed' };
      mails.push(mail);
      return { ok: true };
    },
    sendCode: async (email, type) => {
      if (state.mailWorks) codes.push({ email, type });
      return { ok: state.mailWorks };
    },
    fetch: (async (url: string) => {
      state.asked.push(String(url));
      return new Response(JSON.stringify([{ name: 'Miradouro da Graça', display_name: 'Miradouro da Graça, Lisboa', lat: '38.7163', lon: '-9.1316' }]));
    }) as never,
    putFile: async (key, body) => void files.set(key, body),
    deleteFiles: async (keys) => keys.forEach((k) => files.delete(k))
  });
  const addUser = (id: string) =>
    db.insert(t.user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  return { db, sqlite, ctx, addUser, mails, codes, files, state };
}

let n = 0;
export const place = (over: Partial<Place> & { lat: number; lng: number }): Place => ({
  id: `p${n++}`, name: 'Place', kind: 'sight', tz: zoneAt(over.lat, over.lng), address: '', minutes: 60, opens: null, closes: null,
  meal: null, note: '', notePrivate: false, addedBy: null, ...over
});
export const stop = (dayId: string, pos: number, over: Partial<Stop> & { lat: number; lng: number }): Stop => ({ ...asStop(place(over), dayId, pos), ...over });
export const day = (id: string, date: string, over: Partial<Day> = {}): Day => ({ id, date, title: '', note: '', notePrivate: false, startMin: 540, endMin: 1320, ...over });
export const person = (id: string, over: Partial<Traveler> = {}): Traveler => ({ id, name: id[0]!.toUpperCase() + id.slice(1), role: 'traveler', joined: false, left: false, about: '', ...over });

export function trip(id = 'trip-1', over: Partial<TripDoc> = {}): TripDoc {
  return {
    ...emptyDoc({ id, name: 'Lisbon', summary: '', currency: 'USD', rates: {}, mode: 'transit', pace: 1 }),
    travelers: [person('ana', { role: 'planner' }), person('ben'), person('cleo')], days: [day('d1', '2026-05-12'), day('d2', '2026-05-13')], ...over
  };
}
/** Points in central Lisbon, about 450 m apart, running north. */
export const north = (i: number) => ({ lat: 38.71 + i * 0.004, lng: -9.14 });
