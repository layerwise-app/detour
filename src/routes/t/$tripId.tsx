import { useEffect } from 'react';
import { createFileRoute, Link, Outlet, useRouter } from '@tanstack/react-router';
import { TripFrame } from '~/components/app/TripFrame';
import { SiteHeader } from '~/components/site/Frame';
import { keepOffline } from '~/client/offline';
import { TripProvider } from '~/client/use-trip';
import { seo } from '~/utils/seo';

/** Trips open in the browser only, so nothing about them is ever in the page source. */
export const Route = createFileRoute('/t/$tripId')({
  ssr: false,
  head: () => seo({ title: 'Your trip', noindex: true }),
  pendingComponent: Opening,
  component: TripLayout
});

function TripLayout() {
  const { tripId } = Route.useParams();
  return (
    <TripProvider key={tripId} id={tripId}>
      {(snap, store) =>
        snap.status === 'loading' ? <Opening />
        : snap.status === 'ready' ? <TripFrame><Offline tripId={tripId} name={snap.doc!.trip.name} /><Outlet /></TripFrame>
        : <Shut status={snap.status} tripId={tripId} onRetry={() => void store.start()} />}
    </TripProvider>
  );
}

function Offline({ tripId, name }: { tripId: string; name: string }) {
  const router = useRouter();
  useEffect(() => keepOffline(router, tripId), [router, tripId]);
  useEffect(() => {
    document.title = name;
  }, [name]);
  return null;
}

function Opening() {
  return <main className='opening' role='status'><p>Unfolding the trip…</p></main>;
}

function Shut({ status, tripId, onRetry }: { status: string; tripId: string; onRetry: () => void }) {
  const [title, text] =
    status === 'signin' ? ['Sign in first', 'This trip is saved in an account. If you were invited, open the invitation link again.']
    : status === 'gone' ? ['You are not on this trip', 'Either the trip was deleted, or a planner took you off it. If that is a mistake, ask them for a new invitation.']
    : status === 'missing' ? ['No copy on this device', 'You are offline, and this trip was never opened here. It will load when the connection is back.']
    : ['The trip did not open', 'Something went wrong on our side. Your changes are not lost.'];
  return (
    <>
      <SiteHeader />
      <main className='lost'>
        <h1>{title}</h1>
        <p>{text}</p>
        <p className='row'>
          {status === 'signin' ? <Link to='/sign-in' search={{ next: `/t/${tripId}` }} className='btn btn-go'>Sign in</Link> : status !== 'gone' && <button type='button' className='btn btn-go' onClick={onRetry}>Try again</button>}
          <Link to='/dashboard' className='btn'>My trips</Link>
        </p>
      </main>
    </>
  );
}
