import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { TripPage } from '~/components/trip/TripPage';
import { SiteFooter, SiteHeader } from '~/components/site/Frame';
import { useKeepSample } from '~/client/use-keep-sample';
import { config } from '~/config';
import { getSample } from '~/server/functions';
import { seo } from '~/utils/seo';

const HERO: Record<string, string> = { 'mexico-city': 'mx-castillo', iceland: 'is-jokulsarlon' };

export const Route = createFileRoute('/trips/$slug')({
  loader: async ({ params }) => {
    if (params.slug === config.samples[0]) throw redirect({ to: '/' });
    const doc = await getSample({ data: { slug: params.slug } });
    if (!doc) throw notFound();
    return doc;
  },
  head: ({ loaderData, params }) =>
    loaderData
      ? seo({ title: `${loaderData.trip.name}, on ${config.name}`, description: loaderData.trip.summary, path: `/trips/${params.slug}` })
      : seo({ title: 'Trip not found', noindex: true }),
  component: SampleTrip
});

function SampleTrip() {
  const doc = Route.useLoaderData();
  const { slug } = Route.useParams();
  const keep = useKeepSample(slug);
  return (
    <>
      <SiteHeader />
      <TripPage
        key={slug} doc={doc} hero={HERO[slug]}
        onKeep={keep}
      />
      <SiteFooter />
    </>
  );
}
