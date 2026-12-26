import { createFileRoute } from '@tanstack/react-router';
import { env } from 'cloudflare:workers';
import { AppError } from '~/server/context';
import { requestContext } from '~/server/request.server';
import { photoKey } from '~/server/trips';

/** Uploaded photos stay private in Storage. Every request checks who is asking, even when the copy is cached. */
export const Route = createFileRoute('/api/photo/$id')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const no = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
        try {
          const ctx = await requestContext();
          const key = await photoKey(ctx, { id: params.id, token: new URL(request.url).searchParams.get('r') });
          const headers = { 'cache-control': 'private, no-cache', etag: `"${params.id}"`, 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff' };
          if (request.headers.get('if-none-match') === headers.etag) return new Response(null, { status: 304, headers });
          const file = await env.STORAGE.get(key);
          if (!file) return no();
          return new Response(file.body, { headers: { ...headers, 'content-type': file.contentType } });
        } catch (error) {
          if (error instanceof AppError) return no();
          throw error;
        }
      }
    }
  }
});
