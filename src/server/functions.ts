import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { config } from '~/config';
import { dateRange } from '~/lib/trip/time';
import type { TripDoc } from '~/lib/trip/types';
import type { Envelope } from '~/lib/trip/ops';
import { sendCode as code } from './account';
import { AppError } from './context';
import { requestContext } from './request.server';
import { findPlaces as search } from './places';
import { sampleDoc, wholeSample } from './samples';
import * as trips from './trips';

const tripId = z.string().min(1).max(64);
const token = z.string().max(64);
const role = z.enum(['planner', 'traveler']);
const doc = z.custom<TripDoc>((v) => typeof v === 'object' && v !== null && JSON.stringify(v).length < 3_000_000);

export const listTrips = createServerFn({ method: 'GET' }).handler(async () => {
  const ctx = await requestContext();
  return ctx.user ? trips.listTrips(ctx) : null;
});
export const adoptTrip = createServerFn({ method: 'POST' })
  .validator(z.object({ doc, me: z.string().max(64) }))
  .handler(async ({ data }) => trips.adoptTrip(await requestContext(), data));
// `strict: false`: edits carry field values of any JSON type; the schemas in fields.ts check them.
export const getTrip = createServerFn({ method: 'GET', strict: false })
  .validator(z.object({ tripId }))
  .handler(async ({ data }) => trips.getTrip(await requestContext(), data));
export const syncTrip = createServerFn({ method: 'POST', strict: false })
  .validator(z.object({ tripId, cursor: z.number().int().min(0), ops: z.array(z.custom<Envelope>((v) => typeof v === 'object' && v !== null)).max(200) }))
  .handler(async ({ data }) => trips.syncTrip(await requestContext(), data));
export const deleteTrip = createServerFn({ method: 'POST' })
  .validator(z.object({ tripId }))
  .handler(async ({ data }) => trips.deleteTrip(await requestContext(), data));

export const sendCode = createServerFn({ method: 'POST' })
  .validator(z.discriminatedUnion('type', [
    z.object({ type: z.literal('confirm') }),
    z.object({ type: z.literal('reset'), email: z.string().max(320) })
  ]))
  .handler(async ({ data }) => code(await requestContext(), data));

export const readerLink = createServerFn({ method: 'POST' })
  .validator(z.object({ tripId, action: z.enum(['show', 'on', 'off', 'renew']) }))
  .handler(async ({ data }) => trips.readerLink(await requestContext(), data));
export const readTrip = createServerFn({ method: 'GET' })
  .validator(z.object({ token }))
  .handler(async ({ data }) => {
    setResponseHeader('x-robots-tag', 'noindex, nofollow');
    setResponseHeader('referrer-policy', 'no-referrer');
    return trips.readTrip(await requestContext(), data);
  });

export const listInvites = createServerFn({ method: 'GET' })
  .validator(z.object({ tripId }))
  .handler(async ({ data }) => {
    const ctx = await requestContext();
    const rows = await trips.listInvites(ctx, data);
    await trips.sweep(ctx).catch(() => {});
    return rows;
  });
export const createInvite = createServerFn({ method: 'POST' })
  .validator(z.object({ tripId, travelerId: z.string().max(64).nullable(), name: z.string().max(200), email: z.string().max(320), role }))
  .handler(async ({ data }) => trips.createInvite(await requestContext(), data));
export const cancelInvite = createServerFn({ method: 'POST' })
  .validator(z.object({ tripId, id: z.string().max(64) }))
  .handler(async ({ data }) => trips.cancelInvite(await requestContext(), data));
export const previewInvite = createServerFn({ method: 'GET' })
  .validator(z.object({ token }))
  .handler(async ({ data }) => {
    setResponseHeader('x-robots-tag', 'noindex, nofollow');
    setResponseHeader('referrer-policy', 'no-referrer');
    return trips.previewInvite(await requestContext(), data);
  });
export const acceptInvite = createServerFn({ method: 'POST' })
  .validator(z.object({ token }))
  .handler(async ({ data }) => trips.acceptInvite(await requestContext(), data));

export const findPlaces = createServerFn({ method: 'POST' })
  .validator(z.object({ query: z.string().max(400) }))
  .handler(async ({ data }) => search(await requestContext(), data));

export const uploadPhoto = createServerFn({ method: 'POST' })
  .validator((form: FormData) => {
    const file = form.get('file');
    if (!(form instanceof FormData) || !(file instanceof File)) throw new Error('[invalid] Choose a photo.');
    const text = (k: string) => String(form.get(k) ?? '');
    return {
      file, tripId: text('tripId'), targetId: text('targetId') || null, dayId: text('dayId') || null,
      alt: text('alt'), caption: text('caption'), width: Number(text('width')), height: Number(text('height'))
    };
  })
  .handler(async ({ data: { file, ...data } }) => {
    if (file.size > 10 * 1024 * 1024) throw new AppError('limit', 'Photos can be up to 10 MB.');
    return trips.addPhoto(await requestContext(), { ...data, bytes: await file.arrayBuffer() });
  });

/** Sample trips go through the same filter as a reader link. */
export const getSample = createServerFn({ method: 'GET' })
  .validator(z.object({ slug: z.string().max(40) }))
  .handler(({ data }) => sampleDoc(data.slug));

/** The whole sample, for the copy someone keeps. Asked for when they press the button, never part of a page. */
export const getWholeSample = createServerFn({ method: 'GET' })
  .validator(z.object({ slug: z.string().max(40) }))
  .handler(({ data }) => wholeSample(data.slug));

/** The landing page: the first sample in full, and a line about each of the others. */
export const getLanding = createServerFn({ method: 'GET' }).handler(() => {
  const [first, ...rest] = config.samples;
  return {
    doc: sampleDoc(first)!,
    others: rest.map((slug) => {
      const d = sampleDoc(slug)!;
      const dates = d.days.map((x) => x.date).sort();
      return {
        slug, to: `/trips/${slug}`, name: d.trip.name, summary: d.trip.summary, dates: dateRange(dates[0]!, dates.at(-1)!),
        photo: d.photos.find((p) => p.key === `sample:${TEASER[slug]}`) ?? d.photos[0] ?? null
      };
    })
  };
});
// The places each group dropped. Their photos appear nowhere else.
const TEASER: Record<string, string> = { 'mexico-city': 'mx-xochimilco', iceland: 'is-svartifoss' };
