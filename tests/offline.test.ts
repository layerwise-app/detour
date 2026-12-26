import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

type Handler = (e: Record<string, unknown>) => void;

/** Runs the real public/sw.js against a small stand-in for the browser. */
function worker(network: (url: string) => Response | null) {
  const handlers = new Map<string, Handler>();
  const kept = new Map<string, Response>();
  const path = (u: string | URL | { url: string }) => new URL(typeof u === 'object' && 'url' in u ? u.url : String(u), 'https://detour.test').pathname;
  const cache = { match: async (u: string | URL) => kept.get(path(u))?.clone(), put: async (u: string | URL, r: Response) => void kept.set(path(u), r) };
  const fetch = vi.fn(async (u: string | URL | { url: string }) => {
    const r = network(path(u));
    if (!r) throw new TypeError('offline');
    return r;
  });
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    URL, Set, Promise, fetch, location: { origin: 'https://detour.test' },
    caches: { open: async () => cache, keys: async () => [], delete: async () => true },
    self: { addEventListener: (type: string, fn: Handler) => handlers.set(type, fn), skipWaiting: () => {}, clients: { claim: async () => {} } }
  });
  const ask = (pathname: string, mode = 'navigate') => {
    let answer: Promise<Response> | null = null;
    handlers.get('fetch')!({ request: { method: 'GET', url: `https://detour.test${pathname}`, mode }, respondWith: (r: Promise<Response>) => (answer = r) });
    return answer as Promise<Response> | null;
  };
  const keep = async (urls: string[]) => {
    let done: unknown;
    handlers.get('message')!({ data: { type: 'keep', urls }, waitUntil: (p: unknown) => (done = p) });
    await done;
  };
  return { ask, keep, kept };
}

describe('without a connection', () => {
  it('opens the pages of a trip that was opened before', async () => {
    let online = true;
    const w = worker((p) => (online ? new Response(`page ${p}`) : null));
    await w.keep(['/t/abc', '/t/abc/today', '/assets/x.js']);
    online = false;
    expect(await (await w.ask('/t/abc/today'))!.text()).toBe('page /t/abc/today');
    expect(await (await w.ask('/t/abc/money'))!.text()).toBe('page /t/abc');
    expect(await (await w.ask('/assets/x.js', 'no-cors'))!.text()).toBe('page /assets/x.js');
  });
  it('never keeps server calls, uploaded photos, or shared links', async () => {
    const w = worker(() => new Response('secret'));
    const paths = ['/_serverFn/x', '/api/photo/1', '/api/auth/get-session', '/r/token', '/invite/token', '/sign-in'];
    await w.keep(paths);
    expect([...w.kept.keys()]).toEqual([]);
    for (const p of paths) expect(w.ask(p, 'cors')).toBeNull();
  });
});
