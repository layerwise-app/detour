import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { OtherTrips, TripPage } from '~/components/trip/TripPage';
import { SiteFooter, SiteHeader } from '~/components/site/Frame';
import { freshCopy, keepLocal } from '~/client/keep';
import { config } from '~/config';
import { site, siteUrl } from '~/lib/site';
import { getLanding } from '~/server/functions';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/')({
  loader: () => getLanding(),
  head: ({ loaderData }) =>
    seo({
      title: `${loaderData?.doc.trip.name ?? config.name}, on ${config.name}`,
      description: `${loaderData?.doc.trip.summary ?? ''} ${site.description}`.trim(),
      path: '/',
      jsonLd: { '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: siteUrl('/') }
    }),
  component: Home
});

function Home() {
  const { doc, others } = Route.useLoaderData();
  const navigate = useNavigate();
  return (
    <>
      <SiteHeader />
      <TripPage
        doc={doc} hero='pt-dom-luis'
        onKeep={(mine) => {
          const copy = freshCopy(mine);
          const id = keepLocal(copy, copy.travelers.find((t) => t.role === 'planner')!.id);
          if (id) void navigate({ to: '/t/$tripId', params: { tripId: id } });
        }}
      />
      <OtherTrips trips={others} />
      <SiteFooter />
    </>
  );
}
