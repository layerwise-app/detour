import { useState, type ReactNode } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { config } from '~/config';
import { useTrip } from '~/client/use-trip';
import { starredBy } from '~/lib/trip/ops';
import { Mark } from '~/components/site/Frame';
import { Dialog } from './ui';
import { nameOf } from './words';

const { parts } = config;
const PAGES = [
  ['/t/$tripId', 'Plan', true], ['/t/$tripId/today', 'Today', true], ['/t/$tripId/bookings', 'Bookings', parts.bookings],
  ['/t/$tripId/packing', 'Packing', parts.packing], ['/t/$tripId/money', 'Money', parts.money],
  ['/t/$tripId/photos', 'Photos', parts.photos], ['/t/$tripId/people', 'People', true], ['/t/$tripId/files', 'Trip and files', true]
] as const;

/** Header, sections, and the questions that wait for an answer. */
export function TripFrame({ children }: { children: ReactNode }) {
  const { doc, snap, store, me, local } = useTrip();
  const [more, setMore] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const params = { tripId: doc.trip.id };
  const pages = PAGES.filter((p) => p[2]);
  const link = (p: (typeof PAGES)[number], extra?: () => void) => (
    <Link key={p[0]} to={p[0]} params={params} activeOptions={{ exact: true, includeSearch: false }} onClick={extra}>{p[1]}</Link>
  );
  const here = PAGES.find((p) => path.replace(/\/$/, '') === p[0].replace('$tripId', doc.trip.id));
  const state = !snap.stored ? 'This browser is not saving. Download the trip file before you close it.'
    : local ? null : !snap.online ? `Offline. ${snap.unsent ? `${snap.unsent} ${snap.unsent === 1 ? 'change waits' : 'changes wait'} here.` : 'Showing the last copy.'}`
    : snap.unsent ? 'Saving…' : null;
  return (
    <div className='app'>
      <header className='app-bar'>
        <Link to='/dashboard' className='app-home' aria-label='My trips'><Mark /></Link>
        <span className='app-trip'>{doc.trip.name}</span>
        <nav className='app-nav' aria-label='Parts of the trip'>{pages.map((p) => link(p))}</nav>
        <div className='app-side'>
          {state && <span className='app-state' role='status' data-problem={!snap.online || !snap.stored ? '' : undefined}>{state}</span>}
          {local ? (
            <label className='speak'>
              <span>Speaking as</span>
              <select value={me} onChange={(e) => store.setMe(e.target.value)}>
                {doc.travelers.filter((t) => !t.left).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          ) : <span className='app-me'>{nameOf(doc, me)}</span>}
        </div>
      </header>
      <Questions />
      {children}
      <nav className='app-tabs' aria-label='Parts of the trip'>
        {pages.slice(0, 3).map((p) => link(p))}
        <button type='button' aria-haspopup='dialog' data-status={here && !pages.slice(0, 3).includes(here) ? 'active' : undefined} onClick={() => setMore(true)}>More</button>
      </nav>
      {more && (
        <Dialog title={doc.trip.name} onClose={() => setMore(false)}>
          <nav className='more' aria-label='More parts of the trip'>
            {pages.slice(3).map((p) => link(p, () => setMore(false)))}
            <Link to='/dashboard'>My trips</Link>
          </nav>
          <p className='fine'><Powered /></p>
        </Dialog>
      )}
    </div>
  );
}

export const Powered = () => <a className='powered-text' href='https://layerwise.app' target='_blank' rel='noopener noreferrer'>Powered by Layerwise</a>;

/** Someone wants to drop a starred place. Only its owner can say yes. */
function Questions() {
  const { doc, me, act } = useTrip();
  const open = doc.stops.filter((s) => s.dropAskedBy);
  const mine = open.filter((s) => starredBy(doc, s.id).includes(me));
  const sent = open.filter((s) => s.dropAskedBy === me && !mine.includes(s));
  if (!mine.length && !sent.length) return null;
  return (
    <div className='questions'>
      {mine.map((s) => (
        <div key={s.id} role='group' aria-label={`Question about ${s.name}`}>
          <p><strong>{s.dropAskedBy === me ? 'You' : nameOf(doc, s.dropAskedBy)} asked: can {s.name} go?</strong> It has your star, so it stays unless you say so.</p>
          <button type='button' className='btn' onClick={() => act({ t: 'answerDrop', id: s.id, drop: false })}>Keep it</button>
          <button type='button' className='btn' onClick={() => act({ t: 'answerDrop', id: s.id, drop: true })}>Let it go</button>
        </div>
      ))}
      {sent.map((s) => <p key={s.id}>You asked {starredBy(doc, s.id).map((id) => nameOf(doc, id)).join(' and ')} about dropping {s.name}. It stays until they answer.</p>)}
    </div>
  );
}
