import { beforeEach, describe, expect, it } from 'vitest';
import { freshCopy } from '~/client/keep';
import { safeNext } from '~/client/next';
import { TripStore, type Notice, type Remote } from '~/client/trip-store';
import { adoptAll, Vault } from '~/client/vault';
import type { TripDoc } from '~/lib/trip/types';
import { wholeSample } from '~/server/samples';
import * as s from '~/server/trips';
import { north, stop, trip, world } from './helpers';

class Shelf implements Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'> {
  map = new Map<string, string>();
  full = false;
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.full) throw new Error('QuotaExceededError'); this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

let w: ReturnType<typeof world>;
const doc = (id = 'trip-1'): TripDoc => trip(id, { stops: [0, 1, 2].map((i) => stop('d1', i, { id: `${id}-s${i}`, name: `S${i}`, ...north(i) })) });

/** A phone: its own storage, its own connection. */
function phone(who: string) {
  const vault = new Vault(new Shelf());
  const net = { on: true };
  const wire = async <T>(f: () => Promise<T>): Promise<T> => {
    if (!net.on) throw new TypeError('Failed to fetch');
    return structuredClone(await f());
  };
  const remote: Remote = { open: (tripId) => wire(() => s.getTrip(w.ctx(who), { tripId })), sync: (i) => wire(() => s.syncTrip(w.ctx(who), i)) };
  const store = new TripStore('trip-1', vault, remote);
  const notices: Notice[] = [];
  store.onNotice((n) => notices.push(n));
  const view = () => store.getSnapshot();
  return { store, vault, net, notices, view, stop: (id: string) => view().doc!.stops.find((x) => x.id === id)! };
}

beforeEach(async () => {
  w = world();
  for (const u of ['ana', 'ben']) await w.addUser(u);
});

describe('2 phones on the same stop', () => {
  let a: ReturnType<typeof phone>;
  let b: ReturnType<typeof phone>;
  beforeEach(async () => {
    await s.adoptTrip(w.ctx('ana'), { doc: doc(), me: 'ana' });
    const { link } = await s.createInvite(w.ctx('ana'), { tripId: 'trip-1', travelerId: 'ben', name: '', email: '', role: 'traveler' });
    await s.acceptInvite(w.ctx('ben'), { token: link.split('/').at(-1)! });
    [a, b] = [phone('ana'), phone('ben')];
    await Promise.all([a.store.start(), b.store.start()]);
  });
  it('with 1 offline: the earlier edit stands, both are told, and it can be turned around', async () => {
    b.net.on = false;
    b.store.act({ t: 'set', entity: 'stop', id: 'trip-1-s1', fields: { dayId: 'd2', pos: 1 } });
    b.store.act({ t: 'set', entity: 'stop', id: 'trip-1-s2', fields: { minutes: 20 } });
    await b.store.sync();
    expect(b.view()).toMatchObject({ online: false, unsent: 2 });
    expect(b.stop('trip-1-s1').dayId).toBe('d2');

    a.store.act({ t: 'set', entity: 'stop', id: 'trip-1-s1', fields: { pos: 7 } });
    await a.store.sync();
    b.net.on = true;
    await b.store.sync();
    await a.store.sync();
    expect(b.stop('trip-1-s1')).toMatchObject({ dayId: 'd1', pos: 7 });
    expect(b.view().unsent).toBe(0);
    expect(a.stop('trip-1-s2').minutes).toBe(20);
    expect(b.notices[0]!.text).toMatch(/^Ana changed S1 first/);
    expect(a.notices[0]!.text).toMatch(/^Ben also tried to change S1/);

    b.store.act(b.notices[0]!.action!.ops);
    await b.store.sync();
    await a.store.sync();
    for (const p of [a, b]) expect(p.stop('trip-1-s1')).toMatchObject({ dayId: 'd2', pos: 1 });
    expect(a.view().doc).toEqual(b.view().doc);
  });
  it('offline edits survive closing the page', async () => {
    b.net.on = false;
    b.store.act({ t: 'vote', targetId: 'trip-1-s0', value: 1 });
    await b.store.sync();
    b.net.on = true;
    const reopened = new TripStore('trip-1', b.vault, { open: (tripId) => s.getTrip(w.ctx('ben'), { tripId }), sync: (i) => s.syncTrip(w.ctx('ben'), i) });
    await reopened.start();
    await a.store.sync();
    expect(a.view().doc!.votes).toEqual([{ id: 'ben.trip-1-s0', targetId: 'trip-1-s0', travelerId: 'ben', value: 1 }]);
  });
  it('someone who is removed loses the copy on their phone too', async () => {
    a.store.act({ t: 'remove', entity: 'traveler', id: 'ben' });
    await a.store.sync();
    await b.store.sync();
    expect(b.view()).toMatchObject({ status: 'gone', doc: null });
    expect(b.vault.read('trip-1')).toBeNull();
  });
});

describe('signing up', () => {
  const local = (id: string) => ({ v: 1 as const, kind: 'local' as const, doc: doc(id), me: 'ana', role: 'planner' as const, cursor: 0, pending: [], log: [] });
  it('keeps every trip, even when 1 fails on the way', async () => {
    const vault = new Vault(new Shelf());
    for (const id of ['one', 'two', 'three']) vault.write({ ...local(id), doc: { ...doc(id), travelers: doc().travelers.map((t) => ({ ...t, id: `${id}-${t.id}` })), days: doc().days.map((d) => ({ ...d, id: `${id}-${d.id}` })), stops: doc(id).stops.map((x) => ({ ...x, dayId: `${id}-d1` })) }, me: `${id}-ana` });
    let broken = true;
    const send = async (input: { doc: TripDoc; me: string }) => {
      if (broken && input.doc.trip.id === 'two') throw new TypeError('Failed to fetch');
      return s.adoptTrip(w.ctx('ana'), input);
    };
    const first = await adoptAll(vault, send);
    expect(first.saved.toSorted()).toEqual(['one', 'three']);
    expect(first.failed.map((f) => f.id)).toEqual(['two']);
    expect(vault.read('two')!.kind).toBe('local');
    expect(vault.all()).toHaveLength(3);
    broken = false;
    expect((await adoptAll(vault, send)).saved).toEqual(['two']);
    expect((await s.listTrips(w.ctx('ana'))).map((t) => t.id).toSorted()).toEqual(['one', 'three', 'two']);
    const back = await s.getTrip(w.ctx('ana'), { tripId: 'two' });
    expect(back.doc.stops).toHaveLength(3);
    expect(back.role).toBe('planner');
  });
  it('keeps everything a sample brings along: the moment for Today, the small line, and short names', async () => {
    const copy = freshCopy(wholeSample('portugal')!);
    await s.adoptTrip(w.ctx('ana'), { doc: copy, me: copy.travelers[0]!.id });
    const { doc: back } = await s.getTrip(w.ctx('ana'), { tripId: copy.trip.id });
    expect(back.trip).toMatchObject({ moment: { date: '2026-05-11', min: 690 }, finePrint: copy.trip.finePrint, rates: { EUR: '1.17' } });
    const shorts = (d: TripDoc) => Object.fromEntries([...d.stops, ...d.ideas].map((x) => [x.id, x.short ?? null]));
    expect(shorts(back)).toEqual(shorts(copy));
    expect([back.expenses.length, back.packing.length]).toEqual([8, 10]);
  });
  it('survives an answer that got lost: the second try finds the first copy', async () => {
    const vault = new Vault(new Shelf());
    vault.write(local('trip-1'));
    await adoptAll(vault, async (i) => { await s.adoptTrip(w.ctx('ana'), i); throw new TypeError('network'); });
    expect(vault.read('trip-1')!.kind).toBe('local');
    expect((await adoptAll(vault, (i) => s.adoptTrip(w.ctx('ana'), i))).saved).toEqual(['trip-1']);
    expect(await s.listTrips(w.ctx('ana'))).toHaveLength(1);
  });
  it('only ever goes on to pages of this site', () => {
    expect(safeNext('/invite/abc')).toBe('/invite/abc');
    for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example', 'javascript:alert(1)', 3]) expect(safeNext(bad)).toBeUndefined();
  });
});

describe('a full or blocked browser', () => {
  it('says that nothing is being saved and goes on', async () => {
    const shelf = new Shelf();
    const vault = new Vault(shelf);
    vault.write({ v: 1, kind: 'local', doc: doc(), me: 'ana', role: 'planner', cursor: 0, pending: [], log: [] });
    const store = new TripStore('trip-1', vault, {} as Remote);
    await store.start();
    shelf.full = true;
    expect(store.act({ t: 'vote', targetId: 'trip-1-s0', value: 1 })).toBe(true);
    expect(store.getSnapshot()).toMatchObject({ stored: false });
    expect(store.getSnapshot().doc!.votes).toHaveLength(1);
  });
});
