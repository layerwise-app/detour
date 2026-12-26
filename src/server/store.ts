import { and, eq, gt, getTableColumns, getTableName, inArray, max, sql, type SQL } from 'drizzle-orm';
import type { SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';
import * as t from '~/db/schema';
import { applyOp, labelOf, RuleError, touches, type Change, type Envelope } from '~/lib/trip/ops';
import type { Role, TripDoc } from '~/lib/trip/types';
import { AppError, type Ctx } from './context';

const TABLES = {
  travelers: t.traveler, days: t.day, stops: t.stop, ideas: t.idea, votes: t.vote, stars: t.star,
  stays: t.stay, transports: t.transport, expenses: t.expense, photos: t.photo, packing: t.packing
} as const;
type Key = keyof typeof TABLES;
const KEYS = Object.keys(TABLES) as Key[];

/** Columns that stay on the server. */
const SERVER_ONLY = new Set(['tripId', 'userId']);
const columnsOf = (table: SQLiteTable) =>
  Object.entries(getTableColumns(table)).filter(([name]) => !SERVER_ONLY.has(name)) as [string, SQLiteColumn][];
const publicColumns = <T extends SQLiteTable>(table: T) => Object.fromEntries(columnsOf(table)) as Record<string, SQLiteColumn>;

export type Loaded = {
  doc: TripDoc;
  /** Last change included in `doc`. */
  seq: number;
  /** userId of each traveler with access. */
  access: Map<string, string>;
  ownerId: string;
  readerToken: string | null;
};

/** Reads the whole trip in 1 transaction, so `seq` and the records always match. */
export async function loadTrip(ctx: Ctx, tripId: string): Promise<Loaded | null> {
  const { db } = ctx;
  const of = <T extends SQLiteTable & { tripId: SQLiteColumn }>(table: T) =>
    db.select(publicColumns(table)).from(table as SQLiteTable).where(eq(table.tripId, tripId));
  const [trips, seqs, users, ...rows] = await db.batch([
    db.select().from(t.trip).where(eq(t.trip.id, tripId)),
    db.select({ seq: max(t.change.seq) }).from(t.change).where(eq(t.change.tripId, tripId)),
    db.select({ id: t.traveler.id, userId: t.traveler.userId, left: t.traveler.left }).from(t.traveler).where(eq(t.traveler.tripId, tripId)),
    ...KEYS.map((k) => of(TABLES[k]))
  ] as never) as unknown as [
    (typeof t.trip.$inferSelect)[], { seq: number | null }[],
    { id: string; userId: string | null; left: boolean }[], ...Record<string, unknown>[][]
  ];
  const trip = trips[0];
  if (!trip) return null;
  const { ownerId, readerToken, createdAt: _createdAt, ...fields } = trip;
  const doc = { trip: fields } as unknown as TripDoc;
  KEYS.forEach((k, i) => Object.assign(doc, { [k]: rows[i] }));
  doc.votes = doc.votes.map((v) => ({ ...v, id: `${v.travelerId}.${v.targetId}` }));
  doc.stars = doc.stars.map((s) => ({ ...s, id: s.travelerId }));
  return {
    doc, ownerId, readerToken, seq: seqs[0]?.seq ?? 0,
    access: new Map(users.flatMap((u) => (u.userId && !u.left ? [[u.id, u.userId] as const] : [])))
  };
}

/** Many rows in 1 statement with 1 parameter; D1 limits both. */
function upsert(table: SQLiteTable, tripId: string, rows: object[], conflict: SQLiteColumn[]): SQL {
  const cols = columnsOf(table);
  const names = sql.join([sql.identifier('trip_id'), ...cols.map(([, c]) => sql.identifier(c.name))], sql`, `);
  const values = sql.join([sql`${tripId}`, ...cols.map(([key]) => sql`json_extract(value, ${sql.raw(`'$.${key}'`)})`)], sql`, `);
  const keys = new Set(conflict.map((c) => c.name));
  const updates = sql.join(
    cols.filter(([, c]) => !keys.has(c.name)).map(([, c]) => sql`${sql.identifier(c.name)} = excluded.${sql.identifier(c.name)}`), sql`, `
  );
  // Only this trip's rows can be overwritten, even if someone sends another trip's ID.
  return sql`insert into ${sql.identifier(getTableName(table))} (${names}) select ${values} from json_each(${JSON.stringify(rows)}) where true
    on conflict (${sql.join(conflict.map((c) => sql.identifier(c.name)), sql`, `)}) do update set ${updates}
    where ${sql.identifier(getTableName(table))}.trip_id = excluded.trip_id`;
}

const KEY_COLUMNS: Record<Key, SQLiteColumn[]> = {
  travelers: [t.traveler.id], days: [t.day.id], stops: [t.stop.id], ideas: [t.idea.id],
  votes: [t.vote.travelerId, t.vote.targetId], stars: [t.star.travelerId], stays: [t.stay.id],
  transports: [t.transport.id], expenses: [t.expense.id], photos: [t.photo.id], packing: [t.packing.id]
};

/** Statements that turn `before` into `after`. Unchanged rows are the same objects, so they are skipped. */
export function writes(ctx: Ctx, before: TripDoc | null, after: TripDoc) {
  const tripId = after.trip.id;
  const out: unknown[] = [];
  for (const k of KEYS) {
    const old = new Set<object>(before?.[k] ?? []);
    const fresh = after[k].filter((r) => !old.has(r));
    const ids = new Set(after[k].map((r) => r.id));
    const gone = (before?.[k] ?? []).filter((r) => !ids.has(r.id)).map((r) => r.id);
    const table = TABLES[k];
    if (gone.length) {
      const list = sql`(select value from json_each(${JSON.stringify(gone)}))`;
      const key = k === 'votes' ? sql`${t.vote.travelerId} || '.' || ${t.vote.targetId}` : KEY_COLUMNS[k][0]!;
      out.push(ctx.db.delete(table).where(and(eq(table.tripId, tripId), sql`${key} in ${list}`)));
    }
    if (fresh.length) out.push(ctx.db.run(upsert(table, tripId, fresh, KEY_COLUMNS[k])));
  }
  if (before && before.trip !== after.trip) {
    const { id: _id, ...fields } = after.trip;
    out.push(ctx.db.update(t.trip).set(fields).where(eq(t.trip.id, tripId)));
  }
  return out;
}

export type Member = { travelerId: string; role: Role };

export function memberOf(ctx: Ctx, loaded: Loaded | null): Member {
  if (!ctx.user) throw new AppError('signin', 'Sign in to open this trip.');
  if (loaded)
    for (const [travelerId, userId] of loaded.access)
      if (userId === ctx.user.id)
        return { travelerId, role: loaded.doc.travelers.find((x) => x.id === travelerId)!.role };
  // The same words whether the trip exists or not.
  throw new AppError('gone', 'You do not have access to this trip.');
}

export type OpResult = { id: string; state: 'saved' | 'lost' | 'refused'; message?: string };

/**
 * Applies edits. The first statement of the write fails on purpose when anyone
 * saved something after we read the trip; then we read again and retry. That
 * makes edits to 1 trip run one after another, so rules checked here hold.
 */
export async function commit(
  ctx: Ctx, tripId: string, envelopes: Envelope[],
  extra?: (loaded: Loaded, me: Member) => unknown[]
): Promise<{ results: OpResult[]; me: Member }> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const loaded = await loadTrip(ctx, tripId);
    const me = memberOf(ctx, loaded);
    const { doc: before, seq } = loaded!;
    const ids = envelopes.map((e) => e.id);
    const oldest = Math.min(seq, ...envelopes.map((e) => e.base));
    const recent = await ctx.db
      .select({ seq: t.change.seq, opId: t.change.opId, by: t.change.by, touches: t.change.touches, lostTo: t.change.lostTo })
      .from(t.change)
      .where(and(eq(t.change.tripId, tripId), gt(t.change.seq, oldest)));
    const known = ids.length
      ? await ctx.db.select({ opId: t.change.opId, lostTo: t.change.lostTo }).from(t.change)
          .where(and(eq(t.change.tripId, tripId), inArray(t.change.opId, sql`(select value from json_each(${JSON.stringify(ids)}))`)))
      : [];
    const done = new Map(known.map((k) => [k.opId, k.lostTo]));

    let doc = before;
    const results: OpResult[] = [];
    const changes: Omit<typeof t.change.$inferInsert, 'seq' | 'tripId'>[] = [];
    for (const e of envelopes) {
      if (done.has(e.id)) {
        results.push({ id: e.id, state: done.get(e.id) == null ? 'saved' : 'lost' });
        continue;
      }
      const parts = touches(e.op);
      // Someone else changed the same part after this person last looked: the
      // earlier edit stands, and both are told.
      const winner = recent.findLast(
        (c) => c.seq > e.base && c.by !== me.travelerId && c.lostTo === null && parts.some((p) => c.touches.includes(`|${p}|`))
      );
      const label = labelOf(doc, e.op);
      const entry = { opId: e.id, by: me.travelerId, at: ctx.now, op: e.op, touches: parts.length ? `|${parts.join('|')}|` : '' };
      if (winner) {
        changes.push({ ...entry, label, lostTo: winner.seq });
        results.push({ id: e.id, state: 'lost' });
        continue;
      }
      try {
        doc = applyOp(doc, e.op, { id: me.travelerId, role: me.role });
        changes.push({ ...entry, label, lostTo: null });
        results.push({ id: e.id, state: 'saved' });
      } catch (error) {
        if (!(error instanceof RuleError)) throw error;
        results.push({ id: e.id, state: 'refused', message: error.message });
      }
    }
    const more = extra?.(loaded!, me) ?? [];
    if (!changes.length && !more.length) return { results, me };

    const statements = [
      ...changes.map((c, i) =>
        ctx.db.insert(t.change).values({
          ...c, tripId,
          // NULL breaks the NOT NULL rule and cancels the whole batch.
          opId: i === 0
            ? sql`case when coalesce((select max(seq) from change where trip_id = ${tripId}), 0) > ${seq} then null else ${c.opId} end`
            : c.opId
        })
      ),
      ...writes(ctx, before, doc),
      ...more
    ];
    try {
      await ctx.db.batch(statements as never);
      return { results, me };
    } catch (error) {
      const text = `${error} ${(error as Error).cause ?? ''}`;
      if (!/NOT NULL|UNIQUE/i.test(text)) throw error;
    }
  }
  throw new AppError('busy', 'Several people are editing at once. Try again in a moment.');
}

export async function changesSince(ctx: Ctx, tripId: string, cursor: number, limit = 300): Promise<Change[]> {
  return ctx.db
    .select({ seq: t.change.seq, opId: t.change.opId, by: t.change.by, at: t.change.at, label: t.change.label, op: t.change.op, lostTo: t.change.lostTo })
    .from(t.change)
    .where(and(eq(t.change.tripId, tripId), gt(t.change.seq, cursor)))
    .orderBy(t.change.seq)
    .limit(limit);
}
