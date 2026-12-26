import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { readError } from '~/client/errors';
import { Sheet } from '~/components/site/Sheet';
import { SHEET } from '~/components/site/sheet-photos';
import { useSession } from '~/lib/auth-client';
import { acceptInvite, previewInvite } from '~/server/functions';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/invite/$token')({
  loader: ({ params }) => previewInvite({ data: { token: params.token } }),
  head: () => ({ ...seo({ title: 'You are invited', noindex: true }), }),
  headers: () => ({ 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'cache-control': 'private, no-store' }),
  component: Invite
});

const SHUT = {
  used: ['This invitation was used', 'Each one works once. If that was not you, ask for a new one.'],
  expired: ['This invitation has expired', 'They work for 14 days. Ask the person who sent it for a new one.'],
  canceled: ['This invitation was canceled', 'Ask the person who sent it.'],
  unknown: ['No such invitation', 'Check that the whole link was copied, or ask for a new one.']
} as const;

function Invite() {
  const invite = Route.useLoaderData();
  const { token } = Route.useParams();
  const { data: session, isPending } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (invite.tripId)
    return (
      <Sheet title='You are already on this trip' photo={SHEET.invite}>
        <p>{invite.state === 'open' ? 'The invitation is still good for somebody else.' : ''}</p>
        <p><Link to='/t/$tripId' params={{ tripId: invite.tripId }} className='btn btn-go'>Open the trip</Link></p>
      </Sheet>
    );
  if (invite.state !== 'open') {
    const [title, text] = SHUT[invite.state];
    return <Sheet title={title} photo={SHEET.invite}><p>{text}</p><p><Link to='/' className='btn'>See a finished trip</Link></p></Sheet>;
  }
  const join = async () => {
    setBusy(true);
    setError('');
    try {
      const { tripId } = await acceptInvite({ data: { token } });
      await navigate({ to: '/t/$tripId', params: { tripId }, replace: true });
    } catch (e) {
      setError(readError(e).text);
      setBusy(false);
    }
  };
  const next = `/invite/${token}`;
  return (
    <Sheet title={`${invite.from} wants you on "${invite.trip}"`} photo={SHEET.invite}>
      <p>{invite.when && <strong>{invite.when}. </strong>}{invite.role === 'planner' ? 'You will be a planner: you can change everything.' : 'Add places, vote, move stops, and put your 1 star on the thing you will not give up.'}</p>
      {isPending ? <p role='status'>One moment…</p> : session ? (
        <p className='row'><button type='button' className='btn btn-go' disabled={busy} onClick={() => void join()}>{busy ? 'Joining…' : `Join as ${invite.name || session.user.name}`}</button></p>
      ) : (
        <>
          <p>Make an account or sign in, and you land back here.</p>
          <p className='row'><Link to='/sign-up' search={{ next }} className='btn btn-go'>Make an account</Link><Link to='/sign-in' search={{ next }} className='btn'>Sign in</Link></p>
        </>
      )}
      {error && <p className='error' role='alert'>{error}</p>}
    </Sheet>
  );
}
