import type { Change, Envelope } from '~/lib/trip/ops';
import type { Role, TripDoc } from '~/lib/trip/types';

/** What this browser keeps for 1 trip. `kind: local` trips exist nowhere else. */
export type Kept = {
  v: 1;
  kind: 'local' | 'account';
  /** For account trips: the copy the server confirmed, at `cursor`. */
  doc: TripDoc;
  me: string;
  role: Role;
  cursor: number;
  pending: Envelope[];
  log: Change[];
};

const PREFIX = 'detour:trip:';

/** Trips in localStorage. Every call survives a full or blocked store. */
export class Vault {
  constructor(private readonly store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>) {}

  read(id: string): Kept | null {
    try {
      const raw = this.store.getItem(PREFIX + id);
      const kept = raw ? (JSON.parse(raw) as Kept) : null;
      return kept?.v === 1 && kept.doc?.trip?.id === id ? kept : null;
    } catch {
      return null;
    }
  }

  /** False when the browser refused, so the page can say so. */
  write(kept: Kept): boolean {
    try {
      this.store.setItem(PREFIX + kept.doc.trip.id, JSON.stringify(kept));
      return true;
    } catch {
      return false;
    }
  }

  remove(id: string) {
    try {
      this.store.removeItem(PREFIX + id);
    } catch {
      // Nothing to remove when storage is blocked.
    }
  }

  all(): Kept[] {
    const out: Kept[] = [];
    try {
      for (let i = 0; i < this.store.length; i++) {
        const key = this.store.key(i);
        const kept = key?.startsWith(PREFIX) ? this.read(key.slice(PREFIX.length)) : null;
        if (kept) out.push(kept);
      }
    } catch {
      return out;
    }
    return out;
  }
}

export const isTripKey = (key: string | null) => key?.startsWith(PREFIX) ?? false;

/**
 * Moves browser trips into the account that just signed in. A trip leaves the
 * browser's own list only after the server has confirmed it, so a failure in
 * the middle loses nothing and the next try picks up the rest.
 */
export async function adoptAll(
  vault: Vault,
  send: (input: { doc: TripDoc; me: string }) => Promise<{ id: string }>
): Promise<{ saved: string[]; failed: { id: string; name: string; error: unknown }[] }> {
  const saved: string[] = [];
  const failed: { id: string; name: string; error: unknown }[] = [];
  for (const kept of vault.all().filter((k) => k.kind === 'local')) {
    const { id, name } = kept.doc.trip;
    try {
      await send({ doc: kept.doc, me: kept.me });
      // Edits made while the trip was on its way still have to be sent.
      const now = vault.read(id) ?? kept;
      const late = now.log.filter((c) => !kept.log.some((o) => o.opId === c.opId));
      vault.write({
        ...now, doc: kept.doc, kind: 'account', cursor: 0, log: [],
        pending: late.map((c) => ({ id: c.opId, base: 0, op: c.op }))
      });
      saved.push(id);
    } catch (error) {
      failed.push({ id, name, error });
    }
  }
  return { saved, failed };
}
