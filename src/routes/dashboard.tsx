import { useEffect, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { carryOver, leaveAccount } from '~/client/account';
import { readError } from '~/client/errors';
import { vault } from '~/client/keep';
import { SiteFooter, SiteHeader } from '~/components/site/Frame';
import { useSession } from '~/lib/auth-client';
import { dateRange } from '~/lib/trip/time';
import { listTrips } from '~/server/functions';
import { seo } from '~/utils/seo';

type Row = { id: string; name: string; from: string | null; to: string | null; people: string[]; where: 'browser' | 'account' };

export const Route = createFileRoute('/dashboard')({
  head: () => seo({ title: 'My trips', noindex: true }),
  component: MyTrips
});

const kept = (kind: 'local' | 'account'): Row[] =>
  vault().all().filter((k) => k.kind === kind).map(({ doc }) => {
    const dates = doc.days.map((d) => d.date).sort();
    return { id: doc.trip.id, name: doc.trip.name, from: dates[0] ?? null, to: dates.at(-1) ?? null, people: doc.travelers.filter((t) => !t.left).map((t) => t.name), where: kind === 'local' ? 'browser' : 'account' };
  });

function MyTrips() {
  const { data: session, isPending } = useSession();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const user = session?.user.id;
  const load = async () => {
    setError('');
    if (user && kept('local').length) await carryOver();
    let mine: Row[] = [];
    try {
      mine = ((await listTrips()) ?? []).map((t) => ({ ...t, where: 'account' as const }));
    } catch (e) {
      mine = kept('account');
      setError(readError(e).code === 'offline' ? 'You are offline. These are the trips on this device.' : 'Your account did not answer. These are the trips on this device.');
    }
    setRows([...mine, ...kept('local')].sort((a, b) => ((a.from ?? '') > (b.from ?? '') ? -1 : 1)));
  };
  useEffect(() => {
    if (!isPending) void load();
    // `load` only depends on who is signed in.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [isPending, user]);
  return (
    <>
      <SiteHeader />
      <main className='page mine'>
        <h1>My trips</h1>
        {error && <p className='error' role='status'>{error} <button type='button' className='text-btn' onClick={() => void load()}>Try again</button></p>}
        {rows === null ? <p role='status'>Looking for your trips…</p> : rows.length ? (
          <ul className='trips'>
            {rows.map((t) => (
              <li key={t.id}>
                <Link to='/t/$tripId' params={{ tripId: t.id }}>
                  <strong>{t.name}</strong>
                  <span>{t.from ? dateRange(t.from, t.to!) : 'No days yet'}</span>
                  <span>{t.people.join(', ')}</span>
                </Link>
                {t.where === 'browser' && <p className='fine'>Only in this browser</p>}
              </li>
            ))}
          </ul>
        ) : (
          <div className='none'>
            <p className='lead'>No trips yet. Start one, or pull apart somebody else's.</p>
            <p className='row'><Link to='/new' className='btn btn-go'>Plan a trip</Link><Link to='/' className='btn'>See 9 days in Portugal</Link></p>
          </div>
        )}
        {!isPending && (
          <section className='who'>
            {session ? (
              <>
                <h2>{session.user.name}</h2>
                <p>{session.user.email}{session.user.emailVerified ? '' : ', not confirmed yet'}</p>
                <p className='row'>
                  {!session.user.emailVerified && <Link to='/confirm' className='btn'>Confirm the address</Link>}
                  <Link to='/forgot-password' className='text-btn'>Change the password</Link>
                  <button type='button' className='text-btn' onClick={() => void leaveAccount().then(() => { setRows(null); toast('Signed out. Account trips are off this device.'); void load(); }, () => toast.error('Signing out needs a connection.'))}>Sign out</button>
                </p>
              </>
            ) : (
              <>
                <h2>Save and share them</h2>
                <p>Trips made without an account stay in this browser. With an account they are safe, and friends can join.</p>
                <p className='row'><Link to='/sign-up' className='btn btn-go'>Make an account</Link><Link to='/sign-in' className='btn'>Sign in</Link></p>
              </>
            )}
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
