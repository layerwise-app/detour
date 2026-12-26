import { and, asc, count, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { config } from '~/config';
import * as t from '~/db/schema';
import { cleanLine } from '~/lib/trip/clean';
import { checkDoc, TripFileError } from '~/lib/trip/file';
import { envelopeSchema, type Change, type Envelope } from '~/lib/trip/ops';
import { schemas } from '~/lib/trip/fields';
import { imageType, stripMetadata } from '~/lib/trip/image';
import { forReader } from '~/lib/trip/redact';
import { dateRange, longDate } from '~/lib/trip/time';
import type { Role, TripDoc } from '~/lib/trip/types';
import { AppError, type Ctx } from './context';
import { inviteEmail, takeEmail } from './mail';
import { changesSince, commit, loadTrip, memberOf, writes, type Member, type OpResult } from './store';
import { hashToken, newToken, TOKEN } from './tokens';

const DAY = 86400000;

function signedIn(ctx: Ctx) {
  if (!ctx.user) throw new AppError('signin', 'Sign in first.');
  return ctx.user;
}

async function open(ctx: Ctx, tripId: string, need: Role = 'traveler') {
  signedIn(ctx);
  const loaded = await loadTrip(ctx, tripId);
  const me = memberOf(ctx, loaded);
  if (need === 'planner' && me.role !== 'planner') throw new AppError('denied', 'Only a planner can do that.');
  return { loaded: loaded!, me };
}

/** Rows for the membership check alone; polling should not read the whole trip. */
async function memberQuick(ctx: Ctx, tripId: string): Promise<Member> {
  const user = signedIn(ctx);
  const [row] = await ctx.db
    .select({ travelerId: t.traveler.id, role: t.traveler.role })
    .from(t.traveler)
    .where(and(eq(t.traveler.tripId, tripId), eq(t.traveler.userId, user.id), eq(t.traveler.left, false)));
  if (!row) throw new AppError('gone', 'You do not have access to this trip.');
  return row;
}

export type TripCard = { id: string; name: string; from: string | null; to: string | null; people: string[]; role: Role };

export async function listTrips(ctx: Ctx): Promise<TripCard[]> {
  const user = signedIn(ctx);
  const mine = await ctx.db
    .select({ id: t.trip.id, name: t.trip.name, role: t.traveler.role })
    .from(t.traveler)
    .innerJoin(t.trip, eq(t.trip.id, t.traveler.tripId))
    .where(and(eq(t.traveler.userId, user.id), eq(t.traveler.left, false)))
    .orderBy(desc(t.trip.createdAt));
  if (!mine.length) return [];
  const ids = sql`(select value from json_each(${JSON.stringify(mine.map((m) => m.id))}))`;
  const [dates, people] = await ctx.db.batch([
    ctx.db.select({ tripId: t.day.tripId, from: sql<string>`min(${t.day.date})`, to: sql<string>`max(${t.day.date})` })
      .from(t.day).where(inArray(t.day.tripId, ids)).groupBy(t.day.tripId),
    ctx.db.select({ tripId: t.traveler.tripId, name: t.traveler.name }).from(t.traveler)
      .where(and(inArray(t.traveler.tripId, ids), eq(t.traveler.left, false)))
  ]);
  return mine.map((m) => {
    const d = dates.find((x) => x.tripId === m.id);
    return { ...m, from: d?.from ?? null, to: d?.to ?? null, people: people.filter((p) => p.tripId === m.id).map((p) => p.name) };
  });
}

/**
 * Saves a trip that lived in a browser. Keeps its IDs, so sending it twice
 * (a lost answer, a second tab) finds the first copy instead of making another.
 */
export async function adoptTrip(ctx: Ctx, input: { doc: TripDoc; me: string }): Promise<{ id: string }> {
  const user = signedIn(ctx);
  let doc: TripDoc;
  try {
    doc = checkDoc(input.doc);
  } catch (error) {
    if (error instanceof TripFileError) throw new AppError('invalid', error.message);
    throw error;
  }
  const { limits } = config;
  if (doc.stops.length + doc.ideas.length > limits.stopsPerTrip || doc.days.length > limits.tripDays || doc.travelers.length > limits.travelers)
    throw new AppError('limit', 'That trip is larger than this planner can hold.');
  const [existing] = await ctx.db.select({ ownerId: t.trip.ownerId }).from(t.trip).where(eq(t.trip.id, doc.trip.id));
  if (existing) {
    if (existing.ownerId === user.id) return { id: doc.trip.id };
    throw new AppError('denied', 'That trip already belongs to another account.');
  }
  const [owned] = await ctx.db.select({ n: count() }).from(t.trip).where(eq(t.trip.ownerId, user.id));
  if ((owned?.n ?? 0) >= limits.tripsPerAccount) throw new AppError('limit', `An account holds ${limits.tripsPerAccount} trips.`);
  const me = doc.travelers.find((x) => x.id === input.me && !x.left) ?? doc.travelers.find((x) => x.role === 'planner') ?? doc.travelers[0];
  if (!me) throw new AppError('invalid', 'A trip needs at least 1 traveler.');
  // Uploaded photo keys belong to the trip that uploaded them.
  const photos = doc.photos.filter((p) => p.key.startsWith('sample:'));
  const travelers = doc.travelers.map((x) => (x.id === me.id ? { ...x, role: 'planner' as const, joined: true } : { ...x, joined: false }));
  await ctx.db.batch([
    ctx.db.insert(t.trip).values({ ...doc.trip, ownerId: user.id }),
    ...writes(ctx, null, { ...doc, travelers, photos }),
    ctx.db.update(t.traveler).set({ userId: user.id }).where(and(eq(t.traveler.id, me.id), eq(t.traveler.tripId, doc.trip.id)))
  ] as never);
  return { id: doc.trip.id };
}

export type OpenTrip = { doc: TripDoc; cursor: number; me: string; role: Role; log: Change[] };

export async function getTrip(ctx: Ctx, input: { tripId: string }): Promise<OpenTrip> {
  const { loaded, me } = await open(ctx, input.tripId);
  const log = await changesSince(ctx, input.tripId, Math.max(0, await cursorBack(ctx, input.tripId, 60)));
  return { doc: loaded.doc, cursor: loaded.seq, me: me.travelerId, role: me.role, log: log.filter((c) => c.seq <= loaded.seq) };
}

async function cursorBack(ctx: Ctx, tripId: string, n: number) {
  const [row] = await ctx.db.select({ seq: t.change.seq }).from(t.change)
    .where(eq(t.change.tripId, tripId)).orderBy(desc(t.change.seq)).limit(1).offset(n);
  return row?.seq ?? 0;
}

export type Synced = { changes: Change[]; results: OpResult[]; role: Role; more: boolean };

/** Sends edits (if any) and returns everything that happened since `cursor`. */
export async function syncTrip(ctx: Ctx, input: { tripId: string; cursor: number; ops: Envelope[] }): Promise<Synced> {
  let me: Member;
  let results: OpResult[] = [];
  if (input.ops.length) {
    const parsed = z.array(envelopeSchema).max(200).safeParse(input.ops);
    if (!parsed.success) throw new AppError('invalid', 'That change could not be read.');
    const ops = parsed.data as Envelope[];
    for (const { op } of ops) {
      if (op.t === 'add' && op.entity === 'traveler') op.item.role = 'traveler';
      if (op.t === 'add' && op.entity === 'photo') throw new AppError('denied', 'Photos are added by uploading them.');
    }
    const removed = (entity: 'traveler' | 'photo') =>
      ops.flatMap(({ op }) => (op.t === 'remove' && op.entity === entity ? [op.id] : []));
    const photos = removed('photo');
    const keys = photos.length
      ? await ctx.db.select({ id: t.photo.id, key: t.photo.key }).from(t.photo)
          .where(and(eq(t.photo.tripId, input.tripId), inArray(t.photo.id, photos)))
      : [];
    ({ results, me } = await commit(ctx, input.tripId, ops, () =>
      // Runs in the same transaction as the edit, and only for people the edit marked as gone.
      removed('traveler').length
        ? [
            ctx.db.update(t.traveler).set({ userId: null })
              .where(and(eq(t.traveler.tripId, input.tripId), eq(t.traveler.left, true))),
            ctx.db.update(t.invitation).set({ revokedAt: ctx.now })
              .where(and(eq(t.invitation.tripId, input.tripId), isNull(t.invitation.usedAt),
                inArray(t.invitation.travelerId, ctx.db.select({ id: t.traveler.id }).from(t.traveler)
                  .where(and(eq(t.traveler.tripId, input.tripId), eq(t.traveler.left, true))))))
          ]
        : []));
    const saved = new Set(results.filter((r) => r.state === 'saved').map((r) => r.id));
    const files = ops.flatMap(({ id, op }) =>
      saved.has(id) && op.t === 'remove' && op.entity === 'photo' ? keys.filter((k) => k.id === op.id && !k.key.startsWith('sample:')).map((k) => k.key) : []);
    if (files.length) await ctx.deleteFiles(files).catch(() => {});
  } else me = await memberQuick(ctx, input.tripId);
  const changes = await changesSince(ctx, input.tripId, input.cursor);
  return { changes, results, role: me.role, more: changes.length === 300 };
}

export async function deleteTrip(ctx: Ctx, input: { tripId: string }): Promise<void> {
  const { loaded } = await open(ctx, input.tripId, 'planner');
  if (loaded.ownerId !== ctx.user!.id) throw new AppError('denied', 'Only the person who made the trip can delete it.');
  const keys = loaded.doc.photos.map((p) => p.key).filter((k) => !k.startsWith('sample:'));
  await ctx.db.delete(t.trip).where(eq(t.trip.id, input.tripId));
  if (keys.length) await ctx.deleteFiles(keys).catch(() => {});
}

// Reader link

export async function readerLink(ctx: Ctx, input: { tripId: string; action: 'show' | 'on' | 'off' | 'renew' }): Promise<{ token: string | null }> {
  const { loaded } = await open(ctx, input.tripId, 'planner');
  if (input.action === 'show') return { token: loaded.readerToken };
  if (input.action === 'on' && loaded.readerToken) return { token: loaded.readerToken };
  const token = input.action === 'off' ? null : newToken();
  await ctx.db.update(t.trip).set({ readerToken: token }).where(eq(t.trip.id, input.tripId));
  return { token };
}

async function byToken(ctx: Ctx, token: string) {
  if (!TOKEN.test(token)) return null;
  const [row] = await ctx.db.select({ id: t.trip.id }).from(t.trip).where(eq(t.trip.readerToken, token));
  return row ? loadTrip(ctx, row.id) : null;
}

/** The only door a reader has. What comes back has already lost every private field. */
export async function readTrip(ctx: Ctx, input: { token: string }): Promise<{ doc: TripDoc }> {
  const loaded = await byToken(ctx, input.token);
  if (!loaded) throw new AppError('gone', 'This link was turned off, or it never existed. Ask the person who sent it for a new one.');
  return { doc: forReader(loaded.doc) };
}

// Invitations

export type InviteRow = {
  id: string; name: string; email: string; role: Role; expiresAt: number;
  state: 'open' | 'used' | 'expired' | 'canceled'; emailState: string;
};
const stateOf = (i: { usedAt: number | null; revokedAt: number | null; expiresAt: number }, now: number): InviteRow['state'] =>
  i.usedAt ? 'used' : i.revokedAt ? 'canceled' : i.expiresAt <= now ? 'expired' : 'open';

export async function listInvites(ctx: Ctx, input: { tripId: string }): Promise<InviteRow[]> {
  await open(ctx, input.tripId, 'planner');
  const rows = await ctx.db.select().from(t.invitation).where(eq(t.invitation.tripId, input.tripId)).orderBy(asc(t.invitation.createdAt));
  return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, role: r.role, expiresAt: r.expiresAt, state: stateOf(r, ctx.now), emailState: r.emailState }));
}

export async function createInvite(
  ctx: Ctx, input: { tripId: string; travelerId: string | null; name: string; email: string; role: Role }
): Promise<{ link: string; email: 'none' | 'sent' | 'limit' | 'unconfirmed' | 'failed' }> {
  const { loaded, me } = await open(ctx, input.tripId, 'planner');
  const { doc } = loaded;
  const target = input.travelerId ? doc.travelers.find((x) => x.id === input.travelerId) : null;
  if (input.travelerId && (!target || target.left)) throw new AppError('invalid', 'That traveler is no longer on the trip.');
  if (target?.joined) throw new AppError('invalid', `${target.name} has already joined.`);
  const email = input.email.trim().toLowerCase();
  if (email && !/^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[^\s@<>"]{2,}$/.test(email)) throw new AppError('invalid', 'That email address does not look right.');
  const [waiting] = await ctx.db.select({ n: count() }).from(t.invitation).where(
    and(eq(t.invitation.tripId, input.tripId), isNull(t.invitation.usedAt), isNull(t.invitation.revokedAt), sql`${t.invitation.expiresAt} > ${ctx.now}`));
  if ((waiting?.n ?? 0) >= config.limits.travelers) throw new AppError('limit', 'Too many open invitations. Cancel a few first.');

  const token = newToken();
  const id = crypto.randomUUID();
  const expiresAt = ctx.now + config.limits.invitationDays * DAY;
  const name = target?.name ?? cleanLine(input.name, 60);
  // Saved first: the link works even when the email does not.
  await ctx.db.insert(t.invitation).values({
    id, tripId: input.tripId, tokenHash: await hashToken(token), travelerId: target?.id ?? null, role: input.role,
    name, email, invitedBy: me.travelerId, createdAt: ctx.now, expiresAt
  });
  const link = `${ctx.origin}/invite/${token}`;
  if (!email) return { link, email: 'none' };

  let state: 'sent' | 'limit' | 'unconfirmed' | 'failed';
  if (!ctx.user!.emailVerified) state = 'unconfirmed';
  else if (!(await takeEmail(ctx))) state = 'limit';
  else {
    const dates = doc.days.map((d) => d.date).sort();
    const mail = inviteEmail({
      trip: doc.trip.name, from: doc.travelers.find((x) => x.id === me.travelerId)!.name, to: name,
      when: dates.length ? dateRange(dates[0]!, dates.at(-1)!) : '', link, until: longDate(new Date(expiresAt).toISOString().slice(0, 10))
    });
    try {
      state = (await ctx.sendEmail({ to: email, ...mail })).ok ? 'sent' : 'failed';
    } catch {
      state = 'failed';
    }
  }
  await ctx.db.update(t.invitation).set({ emailState: state }).where(eq(t.invitation.id, id));
  return { link, email: state };
}

export async function cancelInvite(ctx: Ctx, input: { tripId: string; id: string }): Promise<void> {
  await open(ctx, input.tripId, 'planner');
  await ctx.db.update(t.invitation).set({ revokedAt: ctx.now })
    .where(and(eq(t.invitation.id, input.id), eq(t.invitation.tripId, input.tripId), isNull(t.invitation.usedAt)));
}

async function findInvite(ctx: Ctx, token: string) {
  if (!TOKEN.test(token)) return null;
  const [row] = await ctx.db.select().from(t.invitation).where(eq(t.invitation.tokenHash, await hashToken(token)));
  return row ?? null;
}

export type InvitePreview =
  | { state: 'open'; trip: string; from: string; name: string; when: string; role: Role; tripId: string | null }
  | { state: 'used' | 'expired' | 'canceled' | 'unknown'; tripId: string | null };

/** What someone sees before joining: the trip's name and who asked, nothing about the plan. */
export async function previewInvite(ctx: Ctx, input: { token: string }): Promise<InvitePreview> {
  const invite = await findInvite(ctx, input.token);
  if (!invite) return { state: 'unknown', tripId: null };
  const loaded = await loadTrip(ctx, invite.tripId);
  const state = stateOf(invite, ctx.now);
  const inside = ctx.user && loaded && [...loaded.access.values()].includes(ctx.user.id) ? invite.tripId : null;
  if (!loaded) return { state: 'unknown', tripId: null };
  if (state !== 'open') return { state, tripId: inside };
  const dates = loaded.doc.days.map((d) => d.date).sort();
  return {
    state, tripId: inside, trip: loaded.doc.trip.name, name: invite.name, role: invite.role,
    from: loaded.doc.travelers.find((x) => x.id === invite.invitedBy)?.name ?? 'A planner',
    when: dates.length ? dateRange(dates[0]!, dates.at(-1)!) : ''
  };
}

export async function acceptInvite(ctx: Ctx, input: { token: string }): Promise<{ tripId: string }> {
  const user = signedIn(ctx);
  const invite = await findInvite(ctx, input.token);
  const state = invite ? stateOf(invite, ctx.now) : 'unknown';
  if (!invite || state !== 'open')
    throw new AppError('invalid', state === 'used' ? 'This invitation was already used. Each one works once.'
      : state === 'expired' ? 'This invitation has expired. Ask for a new one.' : 'This invitation is no longer valid. Ask for a new one.');
  const loaded = await loadTrip(ctx, invite.tripId);
  if (!loaded) throw new AppError('gone', 'That trip was deleted.');
  // Opening your own link should not burn it.
  if ([...loaded.access.values()].includes(user.id)) return { tripId: invite.tripId };

  // Claim first. Only 1 of 2 people clicking at once gets a row back.
  const claimed = await ctx.db.update(t.invitation).set({ usedAt: ctx.now, usedBy: user.id })
    .where(and(eq(t.invitation.id, invite.id), isNull(t.invitation.usedAt), isNull(t.invitation.revokedAt), sql`${t.invitation.expiresAt} > ${ctx.now}`))
    .returning({ id: t.invitation.id });
  if (!claimed.length) throw new AppError('invalid', 'This invitation was already used. Each one works once.');

  const seat = loaded.doc.travelers.find((x) => x.id === invite.travelerId && !x.left && !x.joined);
  const id = seat?.id ?? crypto.randomUUID();
  const name = seat?.name ?? (cleanLine(user.name, 60) || invite.name || 'Traveler');
  const item = { id, name, role: invite.role, joined: true, left: false, about: seat?.about ?? '' };
  await ctx.db.batch([
    seat
      ? ctx.db.update(t.traveler).set({ userId: user.id, joined: true, role: invite.role }).where(eq(t.traveler.id, id))
      : ctx.db.insert(t.traveler).values({ ...item, tripId: invite.tripId, userId: user.id }),
    ctx.db.insert(t.change).values({
      tripId: invite.tripId, opId: `join-${invite.id}`, by: id, at: ctx.now, label: name, touches: '', lostTo: null,
      op: { t: 'join', traveler: item }
    })
  ]);
  return { tripId: invite.tripId };
}

// Photos

export async function addPhoto(
  ctx: Ctx,
  input: { tripId: string; bytes: ArrayBuffer; targetId: string | null; dayId: string | null; alt: string; caption: string; width: number; height: number }
): Promise<{ id: string }> {
  const { loaded, me } = await open(ctx, input.tripId);
  if (loaded.doc.photos.length >= config.limits.photosPerTrip)
    throw new AppError('limit', `A trip holds ${config.limits.photosPerTrip} photos.`);
  if (input.bytes.byteLength > config.limits.photoBytes) throw new AppError('limit', 'Photos can be up to 10 MB.');
  const type = imageType(new Uint8Array(input.bytes));
  if (!type) throw new AppError('invalid', 'Use a JPEG, PNG, or WebP photo.');
  // The browser already redraws the photo, which drops its metadata. Doing it
  // again here covers anyone who skips the browser.
  const bytes = stripMetadata(new Uint8Array(input.bytes));
  const id = crypto.randomUUID();
  const key = `photos/${input.tripId}/${id}.${type}`;
  const photo = schemas.photo.safeParse({
    id, targetId: input.targetId, dayId: input.dayId, key, alt: input.alt, caption: input.caption, credit: '',
    width: input.width, height: input.height, focus: '50% 50%', addedBy: me.travelerId
  });
  if (!photo.success) throw new AppError('invalid', 'That photo could not be read.');
  await ctx.putFile(key, bytes.buffer as ArrayBuffer, `image/${type}`);
  try {
    await commit(ctx, input.tripId, [{ id: `photo-${id}`, base: loaded.seq, op: { t: 'photo', photo: photo.data } }]);
  } catch (error) {
    await ctx.deleteFiles([key]).catch(() => {});
    throw error;
  }
  return { id };
}

/** The Storage key, if this visitor may see the photo: a member, or a reader with a working link. */
export async function photoKey(ctx: Ctx, input: { id: string; token: string | null }): Promise<string> {
  const [row] = await ctx.db.select({ key: t.photo.key, tripId: t.photo.tripId, token: t.trip.readerToken })
    .from(t.photo).innerJoin(t.trip, eq(t.trip.id, t.photo.tripId)).where(eq(t.photo.id, input.id));
  const reader = row?.token && input.token && TOKEN.test(input.token) && row.token === input.token;
  if (!row) throw new AppError('gone', 'No such photo.');
  if (!reader) await memberQuick(ctx, row.tripId);
  return row.key;
}

/** Old rows nobody needs: runs when someone lists invitations, since there are no scheduled tasks. */
export async function sweep(ctx: Ctx): Promise<void> {
  await ctx.db.batch([
    ctx.db.delete(t.invitation).where(and(lt(t.invitation.expiresAt, ctx.now - 60 * DAY), or(isNull(t.invitation.usedAt), lt(t.invitation.usedAt, ctx.now - 60 * DAY)))),
    ctx.db.delete(t.throttle).where(lt(t.throttle.nextAt, ctx.now - DAY)),
    ctx.db.delete(t.emailDay).where(lt(t.emailDay.day, new Date(ctx.now - 60 * DAY).toISOString().slice(0, 10))),
    ctx.db.delete(t.placeSearch).where(lt(t.placeSearch.at, ctx.now - config.places.keepResultsDays * DAY))
  ]);
}
