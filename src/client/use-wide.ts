import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { useSyncExternalStore } from 'react';

/** The server's guess, repeated by the browser while it takes over, so the 2 always match. */
export const isPhoneRequest = createIsomorphicFn()
  .server(() => /Mobi|Android/i.test(getRequestHeader('user-agent') ?? ''))
  .client(() => document.documentElement.dataset.phone === 'true');

export function useWide(px: number): boolean {
  return useSyncExternalStore(
    (fn) => {
      const q = matchMedia(`(min-width: ${px}px)`);
      q.addEventListener('change', fn);
      return () => q.removeEventListener('change', fn);
    },
    () => matchMedia(`(min-width: ${px}px)`).matches,
    () => !isPhoneRequest()
  );
}
