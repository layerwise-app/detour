import { createContext, use, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { Op } from '~/lib/trip/ops';
import type { TripDoc } from '~/lib/trip/types';
import { getTrip, syncTrip } from '~/server/functions';
import { vault } from './keep';
import { TripStore, type Snapshot } from './trip-store';
import { isTripKey } from './vault';

const Current = createContext<{ store: TripStore; snap: Snapshot } | null>(null);

/** Opens 1 trip for every page under /t/. Runs in the browser only. */
export function TripProvider({ id, children }: { id: string; children: (snap: Snapshot, store: TripStore) => ReactNode }) {
  const [store] = useState(() => new TripStore(id, vault(), {
    open: (tripId) => getTrip({ data: { tripId } }),
    sync: (data) => syncTrip({ data })
  }));
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, TripStore.serverSnapshot);
  useEffect(() => {
    const quiet = store.onNotice((n) => {
      const action = n.action && { label: n.action.label, onClick: () => store.act(n.action!.ops) };
      (n.tone === 'problem' ? toast.error : toast)(n.text, { action, duration: action ? 20000 : 7000 });
    });
    const other = (e: StorageEvent) => isTripKey(e.key) && store.reread();
    window.addEventListener('storage', other);
    void store.start();
    const stop = store.watch();
    return () => {
      stop();
      quiet();
      window.removeEventListener('storage', other);
    };
  }, [store]);
  const value = useMemo(() => ({ store, snap }), [store, snap]);
  return <Current value={value}>{children(snap, store)}</Current>;
}

export type Trip = { doc: TripDoc; me: string; planner: boolean; local: boolean; snap: Snapshot; store: TripStore; act: (ops: Op | Op[]) => boolean };

/** The open trip. Only for pages the layout shows once it is ready. */
export function useTrip(): Trip {
  const current = use(Current);
  if (!current?.snap.doc) throw new Error('useTrip needs an open trip');
  const { snap, store } = current;
  const local = snap.kind === 'local';
  return { doc: snap.doc!, me: snap.me, planner: local || snap.role === 'planner', local, snap, store, act: (ops) => store.act(ops) };
}

/** The current minute, for pages that count down. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 10000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}
