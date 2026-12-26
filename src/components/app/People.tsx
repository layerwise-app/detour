import { useCallback, useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { readError } from '~/client/errors';
import { useTrip } from '~/client/use-trip';
import { StarShape } from '~/components/ribbon/Ribbon';
import { useSession } from '~/lib/auth-client';
import { clock, longDate } from '~/lib/trip/time';
import type { Role } from '~/lib/trip/types';
import { cancelInvite, createInvite, listInvites, readerLink } from '~/server/functions';
import type { InviteRow } from '~/server/trips';
import { Field, Pick, Sure, TextField } from './ui';
import { describe, nameOf } from './words';

const ROLES = [['planner', 'Planner: changes everything'], ['traveler', 'Traveler: adds, votes, stars, moves stops']] as const;

export function People() {
  const { doc, me, planner, local, act, snap } = useTrip();
  const [name, setName] = useState('');
  const people = doc.travelers.filter((t) => !t.left).sort((a, b) => Number(b.role === 'planner') - Number(a.role === 'planner') || a.name.localeCompare(b.name));
  const starOf = (id: string) => [...doc.stops, ...doc.ideas].find((p) => p.id === doc.stars.find((s) => s.travelerId === id)?.targetId)?.name;
  return (
    <main className='page'>
      <h1>People</h1>
      <p className='lead'>Everyone gets 1 star, for the thing they will not give up.</p>
      <div className='two'>
        <section>
          <h2>On this trip</h2>
          <ul className='rows'>
            {people.map((t) => (
              <li key={t.id}>
                <h3>{t.name}{t.id === me && ' (you)'}</h3>
                <p className='fine'>{t.role === 'planner' ? 'Planner' : 'Traveler'}{!local && !t.joined && ', not joined yet'}</p>
                <p>{starOf(t.id) ? <><StarShape /> {starOf(t.id)}</> : 'Star still free'}</p>
                {(planner || t.id === me) && (
                  <details className='rarely'>
                    <summary>Change</summary>
                    <div className='form'>
                      <TextField label='Name' value={t.name} maxLength={60} check={(v) => (v ? null : 'Needs a name.')} onSave={(v) => act({ t: 'set', entity: 'traveler', id: t.id, fields: { name: v } })} />
                      <TextField label='A line about them' value={t.about} maxLength={200} onSave={(about) => act({ t: 'set', entity: 'traveler', id: t.id, fields: { about } })} />
                      {planner && !local && <Pick label='Role' value={t.role} options={ROLES} onSave={(role: Role) => act({ t: 'set', entity: 'traveler', id: t.id, fields: { role } })} />}
                      {planner && people.length > 1 && <Sure label={`Take ${t.name} off the trip`} question='They lose access at once. Votes and expenses stay.' yes='Take off' onYes={() => act({ t: 'remove', entity: 'traveler', id: t.id })} />}
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
          {local && (
            <form className='row' onSubmit={(e) => { e.preventDefault(); if (name.trim() && act({ t: 'add', entity: 'traveler', item: { id: crypto.randomUUID(), name: name.trim(), role: 'traveler', joined: false, left: false, about: '' } })) setName(''); }}>
              <Field label='Add someone'>{(id) => <input id={id} className='input' value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete='off' />}</Field>
              <button type='submit' className='btn' disabled={!name.trim()}>Add</button>
            </form>
          )}
        </section>
        <section>
          {local ? (
            <>
              <h2>Share it</h2>
              <p>This trip lives in this browser. On 1 phone or laptop you can already vote for each other: pick who is speaking at the top.</p>
              <p>To send it to friends, make an account. The trip moves over with you.</p>
              <p className='row'><Link to='/sign-up' search={{ next: `/t/${doc.trip.id}/people` }} className='btn btn-go'>Make an account</Link><Link to='/sign-in' search={{ next: `/t/${doc.trip.id}/people` }} className='btn'>Sign in</Link></p>
            </>
          ) : planner ? (snap.online ? <Sharing /> : <><h2>Share it</h2><p>You are offline. Links and invitations need a connection.</p></>) : <><h2>Share it</h2><p>Planners send the invitations. Ask {people.filter((t) => t.role === 'planner').map((t) => t.name).join(' or ')}.</p></>}
        </section>
      </div>
      <Log />
    </main>
  );
}

function Copy({ link, label }: { link: string; label: string }) {
  return (
    <div className='copy'>
      <input className='input' readOnly value={link} aria-label={label} onFocus={(e) => e.target.select()} />
      <button type='button' className='btn' onClick={() => navigator.clipboard.writeText(link).then(() => toast('Link copied.'), () => toast.error('Copying did not work. Select the link and copy it by hand.'))}>Copy</button>
    </div>
  );
}

const SAID = {
  none: 'Send them this link. It works once and expires in 14 days.',
  sent: 'Invitation sent. This link does the same, in case the email gets lost.',
  limit: 'The invitation is saved, but today\'s 60 emails are used up. Send them this link yourself.',
  unconfirmed: 'The invitation is saved, but emails only go out once your own address is confirmed. Send them this link yourself.',
  failed: 'The invitation is saved, but the email did not go out. Send them this link yourself.'
} as const;

function Sharing() {
  const { doc } = useTrip();
  const { data: session } = useSession();
  const tripId = doc.trip.id;
  const [invites, setInvites] = useState<InviteRow[] | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [made, setMade] = useState<{ link: string; email: keyof typeof SAID } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [who, setWho] = useState('');
  const [role, setRole] = useState<Role>('traveler');
  const seats = doc.travelers.filter((t) => !t.left && !t.joined);

  const load = useCallback(() => Promise.all([listInvites({ data: { tripId } }), readerLink({ data: { tripId, action: 'show' } })])
    .then(([rows, r]) => { setInvites(rows); setToken(r.token); setError(''); }, (e) => { setInvites([]); setError(readError(e).text); }), [tripId]);
  useEffect(() => void load(), [load]);
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    try { await f(); setError(''); } catch (e) { setError(readError(e).text); }
    setBusy(false);
  };
  const link = (action: 'on' | 'off' | 'renew', said: string) => run(async () => { setToken((await readerLink({ data: { tripId, action } })).token); toast(said); });
  const open = invites?.filter((i) => i.state === 'open') ?? [];
  return (
    <>
      <h2>Invite someone</h2>
      <form className='form' onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void run(async () => {
          setMade(await createInvite({ data: { tripId, travelerId: who || null, name: String(f.get('name') ?? ''), email: String(f.get('email') ?? ''), role } }));
          await load();
        });
      }}>
        {seats.length > 0 && <Pick label='Who' value={who} options={[['', 'Someone new'], ...seats.map((t) => [t.id, `${t.name}, already on the plan`] as const)]} onSave={setWho} />}
        {!who && <Field label='Name'>{(id) => <input id={id} name='name' className='input' maxLength={60} autoComplete='off' />}</Field>}
        <Field label='Email (optional)' hint={session && !session.user.emailVerified ? <>Emails go out once <Link to='/confirm' search={{ next: `/t/${tripId}/people` }}>your address is confirmed</Link>. A link works right away.</> : 'Leave it empty to get a link only'}>{(id, more) => <input id={id} aria-describedby={more} name='email' type='email' className='input' autoComplete='off' />}</Field>
        <Pick label='Role' value={role} options={ROLES} onSave={setRole} />
        <button type='submit' className='btn btn-go' disabled={busy}>Make the invitation</button>
      </form>
      {made && <div className='made' role='status'><p>{SAID[made.email]}</p><Copy link={made.link} label='Invitation link' /></div>}
      {error && <p className='error' role='alert'>{error}</p>}
      {invites === null && <p className='fine' role='status'>Loading invitations…</p>}
      {open.length > 0 && (
        <ul className='rows invites'>
          {open.map((i) => (
            <li key={i.id}>
              <h3>{i.name || i.email || 'Someone'}</h3>
              <p className='fine'>{i.email && `${i.email}, `}open until {longDate(new Date(i.expiresAt).toISOString().slice(0, 10))}</p>
              <button type='button' className='text-btn' disabled={busy} onClick={() => run(async () => { await cancelInvite({ data: { tripId, id: i.id } }); setMade(null); await load(); })}>Cancel it</button>
            </li>
          ))}
        </ul>
      )}
      <h2 className='gap'>Reader link</h2>
      <p>For people who only want to look. It hides addresses of stays, booking numbers, private notes, and money, and search engines are told to stay away.</p>
      {token ? (
        <>
          <Copy link={`${location.origin}/r/${token}`} label='Reader link' />
          <p className='row'><button type='button' className='text-btn' disabled={busy} onClick={() => link('off', 'The link is off. It stops working now.')}>Turn it off</button><button type='button' className='text-btn' disabled={busy} onClick={() => link('renew', 'New link made. The old one stopped working.')}>Make a new one</button></p>
        </>
      ) : <button type='button' className='btn' disabled={busy || invites === null} onClick={() => link('on', 'The link works now.')}>Turn it on</button>}
    </>
  );
}

function Log() {
  const { doc, snap } = useTrip();
  const [all, setAll] = useState(false);
  const rows = [...snap.log].reverse();
  if (!rows.length) return null;
  return (
    <section className='log' aria-labelledby='log-title'>
      <h2 id='log-title'>What changed</h2>
      <ol>
        {rows.slice(0, all ? 120 : 14).map((c) => {
          const d = new Date(c.at);
          const winner = c.lostTo !== null ? rows.find((r) => r.seq === c.lostTo) : null;
          return (
            <li key={c.opId}>
              <time dateTime={d.toISOString()}>{d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, {clock(d.getHours() * 60 + d.getMinutes())}</time>
              <span><b>{nameOf(doc, c.by)}</b> {c.lostTo === null ? describe(c, doc) : <>{describe(c, doc).replace(/^/, 'also ')}, but {winner ? nameOf(doc, winner.by) : 'someone'} was first, so it was not used</>}</span>
            </li>
          );
        })}
      </ol>
      {rows.length > 14 && !all && <button type='button' className='text-btn' onClick={() => setAll(true)}>Show {rows.length - 14} more</button>}
    </section>
  );
}
