import { config } from '~/config';
import { applyOp, labelOf, RuleError, type Change, type Envelope, type Op } from '~/lib/trip/ops';
import type { Role, TripDoc } from '~/lib/trip/types';
import type { OpenTrip, Synced } from '~/server/trips';
import { readError } from './errors';
import type { Kept, Vault } from './vault';

export type Remote = {
  open: (tripId: string) => Promise<OpenTrip>;
  sync: (input: { tripId: string; cursor: number; ops: Envelope[] }) => Promise<Synced>;
};
export type Status = 'loading' | 'ready' | 'missing' | 'gone' | 'signin' | 'error';
export type Snapshot = {
  status: Status;
  kind: 'local' | 'account';
  doc: TripDoc | null;
  me: string;
  role: Role;
  online: boolean;
  unsent: number;
  log: Change[];
  /** False when this browser cannot store the trip. */
  stored: boolean;
};
export type Notice = { text: string; tone: 'plain' | 'problem'; action?: { label: string; ops: Op[] } };

const EMPTY: Snapshot = { status: 'loading', kind: 'local', doc: null, me: '', role: 'traveler', online: true, unsent: 0, log: [], stored: true };
const LOG = 120;

/**
 * 1 open trip. Edits show at once, wait in `pending`, and go to the server when
 * there is a connection. What the page shows is always the confirmed copy with
 * the waiting edits played on top.
 */
export class TripStore {
  private kept: Kept | null = null;
  private view: TripDoc | null = null;
  private snap: Snapshot = EMPTY;
  private listeners = new Set<() => void>();
  private noticeListeners = new Set<(n: Notice) => void>();
  private running: Promise<void> | null = null;
  private again = false;
  private status: Status = 'loading';
  private online = true;
  private stored = true;

  constructor(readonly id: string, private vault: Vault, private remote: Remote, private newId: () => string = () => crypto.randomUUID()) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  getSnapshot = () => this.snap;
  static serverSnapshot = () => EMPTY;
  onNotice(fn: (n: Notice) => void) {
    this.noticeListeners.add(fn);
    return () => void this.noticeListeners.delete(fn);
  }
  private notify(n: Notice) {
    for (const fn of this.noticeListeners) fn(n);
  }

  private publish() {
    const k = this.kept;
    this.snap = {
      status: this.status, kind: k?.kind ?? 'account', doc: this.view, me: k?.me ?? '', role: k?.role ?? 'traveler',
      online: this.online, unsent: k?.pending.length ?? 0, log: k?.log ?? [], stored: this.stored
    };
    for (const fn of this.listeners) fn();
  }

  private save() {
    if (this.kept) this.stored = this.vault.write(this.kept);
  }

  /** Confirmed copy plus waiting edits. An edit that no longer applies is dropped, not shown half done. */
  private replay() {
    const k = this.kept!;
    let doc = k.doc;
    for (const e of k.pending) {
      try {
        doc = applyOp(doc, e.op, { id: k.me, role: k.role });
      } catch (error) {
        if (!(error instanceof RuleError)) throw error;
      }
    }
    this.view = doc;
  }

  async start() {
    this.kept = this.vault.read(this.id);
    if (this.kept) {
      this.status = 'ready';
      this.replay();
      this.publish();
      if (this.kept.kind === 'local') return;
      if (this.kept.cursor === 0) await this.reload();
      await this.sync();
    } else await this.reload();
  }

  /** Another tab changed this trip. */
  reread() {
    const kept = this.vault.read(this.id);
    if (!kept) return;
    this.kept = kept;
    this.replay();
    this.publish();
  }

  private async reload() {
    try {
      const open = await this.remote.open(this.id);
      const pending = this.kept?.kind === 'account' ? this.kept.pending : [];
      this.kept = { v: 1, kind: 'account', doc: open.doc, me: open.me, role: open.role, cursor: open.cursor, pending, log: open.log.slice(-LOG) };
      this.online = true;
      this.status = 'ready';
      this.save();
      this.replay();
    } catch (error) {
      this.fail(error);
    }
    this.publish();
  }

  private fail(error: unknown) {
    const { code } = readError(error);
    if (code === 'gone') {
      // Access was taken away: the copy on this device goes too.
      this.vault.remove(this.id);
      this.kept = null;
      this.view = null;
      this.status = 'gone';
    } else if (code === 'signin') {
      if (this.kept) this.online = false;
      else this.status = 'signin';
    } else {
      this.online = false;
      if (!this.kept) this.status = code === 'offline' ? 'missing' : 'error';
    }
  }

  setMe(id: string) {
    if (this.kept?.kind !== 'local') return;
    const role = this.kept.doc.travelers.find((t) => t.id === id)?.role ?? 'traveler';
    this.kept = { ...this.kept, me: id, role };
    this.save();
    this.publish();
  }

  /** Applies edits at once. Returns false (and says why) when a rule forbids one. */
  act(ops: Op | Op[]): boolean {
    const k = this.kept;
    if (!k || !this.view) return false;
    const list = Array.isArray(ops) ? ops : [ops];
    if (!list.length) return true;
    // On a browser trip everyone shares 1 screen, so whoever holds it may plan.
    const actor = { id: k.me, role: k.kind === 'local' ? ('planner' as const) : k.role };
    let doc = this.view;
    const done: { op: Op; label: string }[] = [];
    try {
      for (const op of list) {
        const label = labelOf(doc, op);
        doc = applyOp(doc, op, actor);
        done.push({ op, label });
      }
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      this.notify({ text: error.message, tone: 'problem' });
      return false;
    }
    this.view = doc;
    if (k.kind === 'local') {
      const seq = k.cursor;
      const log: Change[] = done.map(({ op, label }, i) => ({ seq: seq + i + 1, opId: this.newId(), by: k.me, at: Date.now(), label, op, lostTo: null }));
      this.kept = { ...k, doc, cursor: seq + done.length, log: [...k.log, ...log].slice(-LOG) };
    } else {
      this.kept = { ...k, pending: [...k.pending, ...done.map(({ op }) => ({ id: this.newId(), base: k.cursor, op }))] };
    }
    this.save();
    this.publish();
    if (k.kind === 'account') void this.sync();
    return true;
  }

  /** Sends what is waiting and fetches what happened. Calls while busy run once more afterwards. */
  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.round();
      } while (this.again && this.status === 'ready');
      this.running = null;
    })();
    return this.running;
  }

  private async round() {
    const k = this.kept;
    if (!k || k.kind !== 'account') return;
    const sending = k.pending.slice(0, 40);
    let answer: Synced;
    try {
      answer = await this.remote.sync({ tripId: this.id, cursor: k.cursor, ops: sending });
    } catch (error) {
      const was = this.online;
      this.fail(error);
      const { code, text } = readError(error);
      if (sending.length && (code === 'invalid' || code === 'denied')) {
        // The server will never take these; keeping them would block the rest.
        this.kept = this.kept && { ...this.kept, pending: this.kept.pending.filter((e) => !sending.includes(e)) };
        this.online = true;
        this.save();
        if (this.kept) this.replay();
        this.notify({ text, tone: 'problem' });
      }
      if (was !== this.online || this.status !== 'ready') this.publish();
      return;
    }
    const now = this.kept;
    if (!now) return;
    const wasOffline = !this.online;
    this.online = true;
    const answered = new Set(answer.results.map((r) => r.id));
    let doc = now.doc;
    let broken = false;
    for (const c of answer.changes) {
      if (c.lostTo !== null) continue;
      try {
        doc = applyOp(doc, c.op, { id: c.by, role: 'planner' });
      } catch {
        broken = true;
        break;
      }
    }
    const { changes } = answer;
    if (!changes.length && !answered.size && now.role === answer.role) {
      if (wasOffline) this.publish();
      return;
    }
    const log = [...now.log, ...changes].slice(-LOG);
    this.kept = {
      ...now, doc, role: answer.role, cursor: changes.at(-1)?.seq ?? now.cursor, log,
      pending: now.pending.filter((e) => !answered.has(e.id))
    };
    for (const r of answer.results) if (r.state === 'refused' && r.message) this.notify({ text: r.message, tone: 'problem' });
    if (broken) await this.reload();
    this.replay();
    this.save();
    this.publish();
    for (const c of changes) if (c.lostTo !== null) this.tellClash(c, log);
    if (answer.more || this.kept.pending.length) this.again = true;
  }

  private tellClash(lost: Change, log: Change[]) {
    const { me, doc } = this.kept!;
    const winner = log.find((c) => c.seq === lost.lostTo);
    const name = (id?: string) => doc.travelers.find((t) => t.id === id)?.name ?? 'Someone';
    if (lost.by === me)
      this.notify({
        text: `${name(winner?.by)} changed ${lost.label || 'the same thing'} first, so that change stands. Yours was kept aside.`,
        tone: 'problem', action: { label: 'Use mine instead', ops: [again(lost.op, this.view!)] }
      });
    else if (winner?.by === me)
      this.notify({ text: `${name(lost.by)} also tried to change ${lost.label || 'the same thing'}. Yours came first and stands.`, tone: 'plain' });
  }

  /** Plans now, then every 10 seconds while the page is visible. */
  watch(): () => void {
    const tick = () => {
      if (document.visibilityState === 'visible') void this.sync();
    };
    const timer = setInterval(tick, config.limits.pollSeconds * 1000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }
}

/** A lost edit, phrased so it works on the trip as it is now. */
export function again(op: Op, doc: TripDoc): Op {
  if (op.t === 'place' && doc.stops.some((s) => s.id === op.id))
    return { t: 'set', entity: 'stop', id: op.id, fields: { dayId: op.dayId, pos: op.pos } };
  if (op.t === 'set' && op.entity === 'stop' && typeof op.fields.dayId === 'string' && doc.ideas.some((i) => i.id === op.id))
    return { t: 'place', id: op.id, dayId: op.fields.dayId, pos: Number(op.fields.pos ?? 1) };
  return op;
}
