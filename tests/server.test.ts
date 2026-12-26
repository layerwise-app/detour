import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import * as t from '~/db/schema';
import type { Envelope, Op } from '~/lib/trip/ops';
import type { TripDoc } from '~/lib/trip/types';
import { sendCode } from '~/server/account';
import { AppError } from '~/server/context';
import { findPlaces } from '~/server/places';
import { sampleDoc } from '~/server/samples';
import * as s from '~/server/trips';
import { north, person, stop, trip, world } from './helpers';

const SECRETS = ['SECRET-STREET', 'SECRET-BOOKING', 'SECRET-RIDE', 'SECRET-NOTE', 'SECRET-BILL', 'SECRET-SOCKS', '38.715', '-9.145'];
const secretTrip = (): TripDoc => trip('trip-1', {
  stops: [
    stop('d1', 0, { id: 'bed', name: 'The house', kind: 'stay', lat: 38.7153217, lng: -9.1453217, address: 'SECRET-STREET 1' }),
    stop('d1', 1, { id: 'view', name: 'View', ...north(1), note: 'SECRET-NOTE in a stop', notePrivate: true }),
    stop('d1', 2, { id: 'walk', name: 'Walk', ...north(2), note: 'Open to all' })
  ],
  stays: [{ id: 'stay', name: 'The house', address: 'SECRET-STREET 1', lat: 38.7153217, lng: -9.1453217, tz: 'Europe/Lisbon', checkIn: '2026-05-12', checkInMin: null, checkOut: '2026-05-13', checkOutMin: null, booking: 'SECRET-BOOKING', note: 'SECRET-NOTE key box', notePrivate: false }],
  transports: [{ id: 'ride', mode: 'train', name: 'Train', fromName: '', fromTz: 'Europe/Lisbon', departDate: '2026-05-12', departMin: 600, toName: '', toTz: 'Europe/Lisbon', arriveDate: '2026-05-12', arriveMin: 700, booking: 'SECRET-RIDE', note: 'SECRET-NOTE', notePrivate: true }],
  expenses: [{ id: 'bill', title: 'SECRET-BILL', amount: 100, currency: 'USD', date: '2026-05-12', paidBy: 'ana', splitWith: ['ana', 'ben'] }],
  packing: [{ id: 'sock', text: 'SECRET-SOCKS', travelerId: 'ana', done: false }]
});

let w: ReturnType<typeof world>;
const env = (id: string, op: Op, base = 0): Envelope => ({ id: `op-${id}-000`, base, op });
const sync = (who: string, ops: Envelope[] = [], cursor = 0) => s.syncTrip(w.ctx(who), { tripId: 'trip-1', cursor, ops });
const tokenOf = (link: string) => link.split('/').at(-1)!;
const join = async (who: string, travelerId: string | null, role: 'traveler' | 'planner' = 'traveler') => {
  const { link } = await s.createInvite(w.ctx('ana'), { tripId: 'trip-1', travelerId, name: who, email: '', role });
  await s.acceptInvite(w.ctx(who), { token: tokenOf(link) });
};
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof AppError ? e.code : `threw ${e}`));

beforeEach(async () => {
  w = world();
  for (const u of ['ana', 'ben', 'cleo', 'eve']) await w.addUser(u);
  await s.adoptTrip(w.ctx('ana'), { doc: secretTrip(), me: 'ana' });
  await join('ben', 'ben');
});

describe('readers', () => {
  it('never get a private field', async () => {
    const { token } = await s.readerLink(w.ctx('ana'), { tripId: 'trip-1', action: 'on' });
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    for (const ctx of [w.ctx(null), w.ctx('eve')]) {
      const text = JSON.stringify(await s.readTrip(ctx, { token: token! }));
      for (const secret of SECRETS) expect(text).not.toContain(secret);
      expect(text).toContain('Open to all');
      expect(text).not.toContain(token!);
      expect(text).not.toContain('@example.com');
    }
  });
  it('samples went through the same filter', () => {
    for (const slug of ['portugal', 'mexico-city', 'iceland']) {
      const doc = sampleDoc(slug)!;
      expect([doc.expenses, doc.packing]).toEqual([[], []]);
      expect(JSON.stringify(doc)).not.toMatch(/DEMO/);
      expect(doc.stays.every((x) => !x.address && !x.booking)).toBe(true);
    }
    expect(sampleDoc('../package')).toBeNull();
  });
  it('lose the link the moment it is turned off or renewed', async () => {
    const link = async (action: 'on' | 'off' | 'renew') => (await s.readerLink(w.ctx('ana'), { tripId: 'trip-1', action })).token;
    const first = (await link('on'))!;
    await w.db.insert(t.photo).values({ id: 'pic', tripId: 'trip-1', targetId: null, dayId: null, key: 'photos/trip-1/pic.webp', alt: '', caption: '', credit: '', width: 1, height: 1, focus: '50% 50%', addedBy: null });
    expect(await s.photoKey(w.ctx(null), { id: 'pic', token: first })).toBe('photos/trip-1/pic.webp');
    const second = (await link('renew'))!;
    expect(second).not.toBe(first);
    expect(await code(s.readTrip(w.ctx(null), { token: first }))).toBe('gone');
    expect(await code(s.readTrip(w.ctx(null), { token: second }))).toBe('ok');
    await link('off');
    expect(await code(s.readTrip(w.ctx(null), { token: second }))).toBe('gone');
    expect(await code(s.photoKey(w.ctx(null), { id: 'pic', token: second }))).not.toBe('ok');
    for (const bad of ['', 'x', "' or 1=1 --aaaaaaaaaaaa", '%'.repeat(22)]) expect(await code(s.readTrip(w.ctx(null), { token: bad }))).toBe('gone');
  });
});

/** Every function that takes a trip, called by someone who may not. */
const doors = (who: Parameters<ReturnType<typeof world>['ctx']>[0]): Record<string, () => Promise<unknown>> => ({
  getTrip: () => s.getTrip(w.ctx(who), { tripId: 'trip-1' }),
  syncRead: () => s.syncTrip(w.ctx(who), { tripId: 'trip-1', cursor: 0, ops: [] }),
  syncWrite: () => s.syncTrip(w.ctx(who), { tripId: 'trip-1', cursor: 0, ops: [env('x', { t: 'vote', targetId: 'view', value: 1 })] }),
  deleteTrip: () => s.deleteTrip(w.ctx(who), { tripId: 'trip-1' }),
  readerLink: () => s.readerLink(w.ctx(who), { tripId: 'trip-1', action: 'show' }),
  listInvites: () => s.listInvites(w.ctx(who), { tripId: 'trip-1' }),
  createInvite: () => s.createInvite(w.ctx(who), { tripId: 'trip-1', travelerId: null, name: 'x', email: '', role: 'planner' }),
  cancelInvite: () => s.cancelInvite(w.ctx(who), { tripId: 'trip-1', id: 'x' }),
  addPhoto: () => s.addPhoto(w.ctx(who), { tripId: 'trip-1', bytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]).buffer, targetId: null, dayId: null, alt: '', caption: '', width: 1, height: 1 }),
  photoKey: () => s.photoKey(w.ctx(who), { id: 'none', token: null })
});

describe('doors', () => {
  it('stay shut for strangers and signed-out visitors', async () => {
    for (const [name, open] of Object.entries(doors('eve'))) expect([name, await code(open())]).toEqual([name, 'gone']);
    for (const [name, open] of Object.entries(doors(null))) expect([name, ['signin', 'gone'].includes(await code(open()))]).toEqual([name, true]);
  });
  it('shut at once for someone who was removed, on every function', async () => {
    expect(await code(doors('ben').getTrip!())).toBe('ok');
    await sync('ana', [env('rm', { t: 'remove', entity: 'traveler', id: 'ben' })]);
    for (const [name, open] of Object.entries(doors('ben'))) expect([name, await code(open())]).toEqual([name, 'gone']);
    expect(await s.listTrips(w.ctx('ben'))).toEqual([]);
  });
  it('keep planner work with planners', async () => {
    const d = doors('ben');
    for (const name of ['deleteTrip', 'readerLink', 'listInvites', 'createInvite', 'cancelInvite']) expect([name, await code(d[name]!())]).toEqual([name, 'denied']);
    const refused: Op[] = [
      { t: 'set', entity: 'trip', id: 'trip-1', fields: { name: 'Mine' } }, { t: 'set', entity: 'traveler', id: 'ben', fields: { role: 'planner' } },
      { t: 'remove', entity: 'traveler', id: 'ana' }, { t: 'set', entity: 'day', id: 'd1', fields: { title: 'x' } }, { t: 'swap', a: 'd1', b: 'd2' },
      { t: 'remove', entity: 'stay', id: 'stay' }, { t: 'set', entity: 'expense', id: 'bill', fields: { amount: 1 } }, { t: 'add', entity: 'traveler', item: person('mal') as never }
    ];
    const { results } = await sync('ben', refused.map((op, i) => env(`no${i}`, op)));
    expect(results.map((r) => r.state)).toEqual(refused.map(() => 'refused'));
    const { doc } = await s.getTrip(w.ctx('ana'), { tripId: 'trip-1' });
    expect(doc.trip.name).toBe('Lisbon');
  });
  it('let travelers add, vote, star, and move stops', async () => {
    const { results } = await sync('ben', [
      env('a', { t: 'vote', targetId: 'view', value: 1 }), env('b', { t: 'star', targetId: 'view' }), env('c', { t: 'set', entity: 'stop', id: 'walk', fields: { pos: 0.5 } }),
      env('d', { t: 'add', entity: 'idea', item: { id: 'new', name: 'Idea', kind: 'sight', lat: 1, lng: 1, tz: 'UTC', address: '', minutes: 30, opens: null, closes: null, meal: null, note: '', notePrivate: false, addedBy: 'ana', status: 'waiting', dayId: null, reason: '', droppedBy: null } })
    ]);
    expect(results.every((r) => r.state === 'saved')).toBe(true);
    const { doc } = await s.getTrip(w.ctx('ana'), { tripId: 'trip-1' });
    expect(doc.ideas[0]!.addedBy).toBe('ben');
    expect(await sync('ana', [env('drop', { t: 'unplace', id: 'view', status: 'dropped', reason: '' }, 99)])).toMatchObject({ results: [{ state: 'refused', message: expect.stringContaining('starred by Ben') }] });
  });
  it('cannot be reached with made-up operations', async () => {
    for (const op of [{ t: 'join', traveler: person('eve', { role: 'planner', joined: true }) }, { t: 'photo', photo: {} }, { t: 'nope' }, { t: 'set', entity: 'stop', id: 'view', fields: { tripId: 'other' } }]) {
      const r = await sync('ben', [env('bad', op as never)]).catch((e: AppError) => e.code);
      expect(r === 'invalid' || (r as { results: { state: string }[] }).results[0]!.state === 'refused').toBe(true);
    }
  });
});

describe('invitations', () => {
  const invite = (over: object = {}) => s.createInvite(w.ctx('ana'), { tripId: 'trip-1', travelerId: null, name: 'Cleo', email: '', role: 'traveler', ...over });
  it('work once', async () => {
    const token = tokenOf((await invite()).link);
    expect(await code(s.acceptInvite(w.ctx('cleo'), { token }))).toBe('ok');
    expect(await code(s.acceptInvite(w.ctx('eve'), { token }))).toBe('invalid');
    expect((await s.previewInvite(w.ctx(null), { token })).state).toBe('used');
  });
  it('let only 1 of 2 people clicking at once in', async () => {
    const token = tokenOf((await invite()).link);
    const got = await Promise.all(['cleo', 'eve'].map((u) => code(s.acceptInvite(w.ctx(u), { token }))));
    expect(got.toSorted()).toEqual(['invalid', 'ok']);
  });
  it('expire after 14 days', async () => {
    const token = tokenOf((await invite()).link);
    w.state.now += 14 * 86400000 - 1000;
    expect((await s.previewInvite(w.ctx(null), { token })).state).toBe('open');
    w.state.now += 2000;
    expect((await s.previewInvite(w.ctx(null), { token })).state).toBe('expired');
    expect(await code(s.acceptInvite(w.ctx('cleo'), { token }))).toBe('invalid');
  });
  it('can be canceled, and are not stored readable', async () => {
    const token = tokenOf((await invite()).link);
    const [row] = await w.db.select().from(t.invitation).where(eq(t.invitation.name, 'Cleo'));
    expect(JSON.stringify(row)).not.toContain(token);
    await s.cancelInvite(w.ctx('ana'), { tripId: 'trip-1', id: row!.id });
    expect(await code(s.acceptInvite(w.ctx('cleo'), { token }))).toBe('invalid');
  });
  it('are saved even when the email fails, is over the limit, or may not go out', async () => {
    expect((await invite({ email: 'c@example.com' })).email).toBe('sent');
    expect(w.mails[0]!.subject).toContain('Lisbon');
    w.state.mailWorks = false;
    const failed = await invite({ email: 'c@example.com' });
    expect(failed.email).toBe('failed');
    expect(await code(s.acceptInvite(w.ctx('cleo'), { token: tokenOf(failed.link) }))).toBe('ok');
    w.state.mailWorks = true;
    expect((await s.createInvite(w.ctx('ana', false), { tripId: 'trip-1', travelerId: null, name: '', email: 'x@example.com', role: 'traveler' })).email).toBe('unconfirmed');
    await w.db.update(t.emailDay).set({ count: 60 });
    expect((await invite({ email: 'c@example.com' })).email).toBe('limit');
  });
  it('escape names in the email', async () => {
    await sync('ana', [env('n', { t: 'set', entity: 'trip', id: 'trip-1', fields: { name: 'A "B" & C' } })]);
    await invite({ email: 'c@example.com' });
    expect(w.mails.at(-1)!.html).toContain('A &#34;B&#34; &#38; C');
  });
});

describe('codes', () => {
  it('stop at 60 emails a day, all kinds together', async () => {
    let sent = 0;
    for (let i = 0; i < 65; i++) {
      w.state.now += 61000;
      if ((await sendCode(w.ctx('ana', false), { type: 'confirm' })).state === 'sent') sent++;
    }
    expect(sent).toBe(60);
    expect(w.codes).toHaveLength(60);
    expect((await sendCode(w.ctx(null), { type: 'reset', email: 'ben@example.com' })).state).toBe('limit');
    w.state.now += 86400000;
    expect((await sendCode(w.ctx(null), { type: 'reset', email: 'ben@example.com' })).state).toBe('sent');
  });
  it('go out at most once a minute to 1 address', async () => {
    const ask = () => sendCode(w.ctx(null), { type: 'reset', email: ' Ben@Example.com ' });
    expect([(await ask()).state, (await ask()).state]).toEqual(['sent', 'wait']);
  });
  it('do not tell strangers who has an account', async () => {
    expect(await sendCode(w.ctx(null), { type: 'reset', email: 'nobody@example.com' })).toEqual({ state: 'sent' });
    expect(w.codes).toEqual([]);
  });
});

describe('2 people', () => {
  const base = async () => (await s.getTrip(w.ctx('ana'), { tripId: 'trip-1' })).cursor;
  it('moving different stops never undo each other', async () => {
    const b = await base();
    await sync('ana', [env('1', { t: 'set', entity: 'stop', id: 'view', fields: { pos: 5 } }, b)]);
    const r = await sync('ben', [env('2', { t: 'set', entity: 'stop', id: 'walk', fields: { pos: 9 } }, b)]);
    expect(r.results[0]!.state).toBe('saved');
    const { doc } = await s.getTrip(w.ctx('ana'), { tripId: 'trip-1' });
    expect(doc.stops.map((x) => [x.id, x.pos]).sort()).toEqual([['bed', 0], ['view', 5], ['walk', 9]]);
  });
  it('moving the same stop: the first stands, both see both', async () => {
    const b = await base();
    await sync('ana', [env('1', { t: 'set', entity: 'stop', id: 'view', fields: { pos: 5 } }, b)]);
    const late = await sync('ben', [env('2', { t: 'set', entity: 'stop', id: 'view', fields: { dayId: 'd2', pos: 1 } }, b)], b);
    expect(late.results[0]!.state).toBe('lost');
    const seen = await sync('ana', [], b);
    expect(seen.changes).toEqual(late.changes);
    expect(seen.changes.map((c) => [c.by, c.lostTo !== null])).toEqual([['ana', false], ['ben', true]]);
    // After seeing it, the second person may still decide otherwise.
    const again = await sync('ben', [env('3', { t: 'set', entity: 'stop', id: 'view', fields: { dayId: 'd2', pos: 1 } }, late.changes.at(-1)!.seq)]);
    expect(again.results[0]!.state).toBe('saved');
  });
  it('writing at the very same moment lose nothing', async () => {
    const b = await base();
    const r = await Promise.all([
      sync('ana', [env('p', { t: 'set', entity: 'stop', id: 'view', fields: { minutes: 45 } }, b)]), sync('ben', [env('q', { t: 'set', entity: 'stop', id: 'walk', fields: { minutes: 50 } }, b)]),
      sync('ben', [env('r', { t: 'vote', targetId: 'view', value: -1 }, b)])
    ]);
    expect(r.flatMap((x) => x.results.map((y) => y.state))).toEqual(['saved', 'saved', 'saved']);
    const { doc } = await s.getTrip(w.ctx('ana'), { tripId: 'trip-1' });
    expect([doc.stops.find((x) => x.id === 'view')!.minutes, doc.stops.find((x) => x.id === 'walk')!.minutes, doc.votes.length]).toEqual([45, 50, 1]);
  });
  it('sending the same edit twice saves it once', async () => {
    const e = env('same', { t: 'set', entity: 'stop', id: 'view', fields: { minutes: 45 } }, await base());
    await sync('ana', [e]);
    expect((await sync('ana', [e])).results[0]!.state).toBe('saved');
    expect(await w.db.select().from(t.change).where(eq(t.change.opId, e.id))).toHaveLength(1);
  });
});

describe('trips from a browser', () => {
  it('can be sent twice without a second copy, and only by their owner', async () => {
    expect(await s.adoptTrip(w.ctx('ana'), { doc: secretTrip(), me: 'ana' })).toEqual({ id: 'trip-1' });
    expect(await code(s.adoptTrip(w.ctx('eve'), { doc: secretTrip(), me: 'ana' }))).toBe('denied');
  });
  it('cannot overwrite rows of another trip', async () => {
    const mine = { ...secretTrip(), trip: { ...secretTrip().trip, id: 'trip-9' } };
    mine.stops = mine.stops.map((x) => ({ ...x, name: 'Hijacked' }));
    await s.adoptTrip(w.ctx('eve'), { doc: mine, me: 'ana' }).catch(() => {});
    const { doc } = await s.getTrip(w.ctx('ana'), { tripId: 'trip-1' });
    expect(doc.stops.map((x) => x.name)).not.toContain('Hijacked');
    expect((await w.db.select().from(t.traveler).where(and(eq(t.traveler.id, 'ana'), eq(t.traveler.tripId, 'trip-1'))))[0]!.userId).toBe('ana');
  });
  it('are removed with everything in them', async () => {
    await s.deleteTrip(w.ctx('ana'), { tripId: 'trip-1' });
    for (const table of [t.stop, t.day, t.traveler, t.change, t.invitation]) expect(await w.db.select().from(table)).toEqual([]);
  });
});

describe('photos', () => {
  const add = (bytes: number[], who = 'ben') => s.addPhoto(w.ctx(who), { tripId: 'trip-1', bytes: Uint8Array.from(bytes).buffer, targetId: 'view', dayId: 'd1', alt: 'x', caption: '<b>Hi</b>', width: 10, height: 10 });
  it('are checked by content and stored without a location', async () => {
    expect(await code(add([60, 115, 118, 103]))).toBe('invalid');
    await add([0xff, 0xd8, 0xff, 0xe1, 0, 8, 69, 120, 105, 102, 0, 0, 0xff, 0xda, 0, 2, 1, 0xff, 0xd9]);
    expect([...new Uint8Array([...w.files.values()][0]!)].join()).not.toContain('69,120,105,102');
    const { doc } = await s.getTrip(w.ctx('ana'), { tripId: 'trip-1' });
    expect(doc.photos[0]!.caption).toBe('Hi');
    await sync('ana', [env('del', { t: 'remove', entity: 'photo', id: doc.photos[0]!.id })]);
    expect(w.files.size).toBe(0);
  });
});

describe('place search', () => {
  it('asks once, stores the answer, and names the app', async () => {
    const a = await findPlaces(w.ctx(null), { query: '  Miradouro da GRAÇA ' });
    const b = await findPlaces(w.ctx('ana'), { query: 'miradouro da graça' });
    expect(a).toEqual(b);
    expect(w.state.asked).toHaveLength(1);
    expect(await code(findPlaces(w.ctx(null), { query: 'x' }))).toBe('invalid');
  });
  it('keeps 1 second between questions', async () => {
    const start = Date.now();
    await Promise.all(['lisbon', 'porto'].map((query) => findPlaces(w.ctx(null), { query })));
    expect(Date.now() - start).toBeGreaterThanOrEqual(1000);
  });
});
