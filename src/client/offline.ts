import type { AnyRouter } from '@tanstack/react-router';

// Browsers list 250 loaded files by default, and the list below needs all of them.
if (typeof performance !== 'undefined' && 'setResourceTimingBufferSize' in performance) performance.setResourceTimingBufferSize(3000);

/**
 * Makes an open trip work without a connection. The trip itself is already in
 * this browser; this keeps the pages and code that show it.
 */
export function keepOffline(router: AnyRouter, tripId: string) {
  if (!('serviceWorker' in navigator)) return;
  const params = { tripId };
  void (async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      // Loads the code for the pages people need on the road before they ask.
      await Promise.all(['/t/$tripId', '/t/$tripId/today', '/t/$tripId/bookings', '/t/$tripId/packing', '/t/$tripId/money'].map((to) => router.preloadRoute({ to, params } as never)));
      const seen = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.startsWith(location.origin));
      (reg.active ?? navigator.serviceWorker.controller)?.postMessage({ type: 'keep', urls: [`/t/${tripId}`, `/t/${tripId}/today`, ...seen] });
    } catch {
      // Without a service worker the trip still opens while the page stays open.
    }
  })();
}
