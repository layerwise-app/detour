import { getRequest, getRequestHeaders, getRequestUrl } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { db } from '~/db';
import { auth } from '~/lib/auth';
import { sendAuthEmail } from '~/lib/auth-email';
import { getStorageErrorCode } from '~/lib/storage';
import { AppError, type Ctx } from './context';

/** The signed-in user comes from the session cookie, never from the browser's input. */
export async function requestContext(headers = getRequestHeaders(), origin = getRequestUrl().origin): Promise<Ctx> {
  // The session cookie is allowed in frames, so another site could post a form
  // with it. Those requests count as nobody.
  const foreign = getRequest().method !== 'GET' && headers.get('sec-fetch-site') === 'cross-site';
  const session = foreign ? null : await auth.api.getSession({ headers });
  return {
    db,
    user: session ? { id: session.user.id, name: session.user.name, email: session.user.email, emailVerified: session.user.emailVerified } : null,
    now: Date.now(),
    origin,
    fetch: (...args) => fetch(...args),
    sendEmail: async (mail) => {
      const { error } = await env.EMAIL.send(mail);
      if (error) console.warn(`[email] ${error.code} ${error.message}`);
      return { ok: !error, code: error?.code };
    },
    sendCode: async (email, type) => {
      try {
        const otp = await auth.api.createVerificationOTP({ body: { email, type } });
        await sendAuthEmail({ email, otp, type });
        return { ok: true };
      } catch (error) {
        console.warn(`[auth email] ${error instanceof Error ? error.message : 'failed'}`);
        return { ok: false };
      }
    },
    putFile: async (key, body, contentType) => {
      try {
        await env.STORAGE.put(key, body, { contentType });
      } catch (error) {
        const code = getStorageErrorCode(error);
        if (code === 'StorageQuotaExceeded') throw new AppError('limit', 'Photo storage is full. Delete a few photos and try again.');
        if (code === 'FileTooLarge') throw new AppError('limit', 'That photo is too large.');
        console.warn('[storage]', error);
        throw new AppError('busy', 'The photo could not be saved. Try again in a moment.');
      }
    },
    deleteFiles: async (keys) => env.STORAGE.delete(keys)
  };
}
