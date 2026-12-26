import type { DrizzleD1Database } from 'drizzle-orm/d1';

/** What every service function gets. Tests pass their own; the app builds it per request. */
export type Ctx = {
  db: DrizzleD1Database;
  /** The signed-in user, or null. Never taken from the request body. */
  user: { id: string; name: string; email: string; emailVerified: boolean } | null;
  now: number;
  origin: string;
  sendEmail: (mail: { to: string; subject: string; html: string; text: string }) => Promise<{ ok: boolean; code?: string }>;
  /** Sends a fresh 6-digit code. The code itself never leaves this function. */
  sendCode: (email: string, type: 'email-verification' | 'forget-password') => Promise<{ ok: boolean }>;
  fetch: typeof fetch;
  putFile: (key: string, body: ArrayBuffer, contentType: string) => Promise<void>;
  deleteFiles: (keys: string[]) => Promise<void>;
};

export type ErrorCode = 'signin' | 'gone' | 'denied' | 'invalid' | 'busy' | 'limit';

/** An error a person may read. The code travels in brackets, so it survives serialization. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly text: string
  ) {
    super(`[${code}] ${text}`);
  }
}
