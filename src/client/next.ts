/** Only paths on this site, so a link cannot send people elsewhere after signing in. */
export function safeNext(next: unknown): string | undefined {
  return typeof next === 'string' && /^\/[A-Za-z0-9_-]/.test(next) && next.length < 300 ? next : undefined;
}
