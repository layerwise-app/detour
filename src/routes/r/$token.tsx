import { useState } from 'react';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { NotFound } from '~/components/NotFound';
import { SiteFooter, SiteHeader } from '~/components/site/Frame';
import { PhotoPage } from '~/components/trip/PhotoPage';
import { TripPage } from '~/components/trip/TripPage';
import { readError } from '~/client/errors';
import { config } from '~/config';
import { readTrip } from '~/server/functions';
import { seo } from '~/utils/seo';

/** The reader link. The server sends a copy that has already lost every private field. */
export const Route = createFileRoute('/r/$token')({
  loader: async ({ params }) => {
    try {
      return { ...(await readTrip({ data: { token: params.token } })), today: new Date().toISOString().slice(0, 10) };
    } catch (error) {
      if (readError(error).code === 'gone') throw notFound();
      throw error;
    }
  },
  head: ({ loaderData }) => seo({ title: loaderData ? `${loaderData.doc.trip.name}, on ${config.name}` : 'Link turned off', noindex: true }),
  headers: () => ({ 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'cache-control': 'private, no-store' }),
  notFoundComponent: () => <NotFound>This link was turned off, or it never existed. Ask the person who sent it for a new one.</NotFound>,
  component: Reader
});

function Reader() {
  const { doc, today } = Route.useLoaderData();
  const { token } = Route.useParams();
  const last = doc.days.map((d) => d.date).sort().at(-1);
  const after = config.parts.photos && doc.photos.length > 0 && last !== undefined && last < today;
  const [plan, setPlan] = useState(!after);
  return (
    <>
      <SiteHeader>
        {after ? (
          <div className='site-nav' role='group' aria-label='Show'>
            <button type='button' aria-pressed={!plan} onClick={() => setPlan(false)}>Photos</button>
            <button type='button' aria-pressed={plan} onClick={() => setPlan(true)}>The plan</button>
          </div>
        ) : <span className='site-nav'>You are reading along</span>}
      </SiteHeader>
      {plan ? <TripPage doc={doc} token={token} /> : <PhotoPage doc={doc} token={token} />}
      <SiteFooter />
    </>
  );
}
