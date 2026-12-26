import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { config } from '~/config';

/** A road that leaves the straight line and comes back. */
export function Mark() {
  return (
    <svg viewBox='0 0 64 64' width='30' height='30' aria-hidden='true'>
      <rect width='64' height='64' fill='var(--town)' />
      <path d='M22 64V58C22 47 50 50 50 32S22 17 22 6V0' fill='none' stroke='var(--route)' strokeWidth='12.5' />
      <rect x='14' y='24.5' width='15' height='15' fill='var(--ink)' />
    </svg>
  );
}

export function Wordmark() {
  return <span className='wordmark'><Mark />{config.name}</span>;
}

const PLACES: Record<(typeof config.samples)[number], string> = { portugal: 'Portugal', 'mexico-city': 'Mexico City', iceland: 'Iceland' };

function SampleLinks() {
  return config.samples.map((slug, i) =>
    i === 0 ? <Link key={slug} to='/' activeOptions={{ exact: true }}>{PLACES[slug]}</Link>
    : <Link key={slug} to='/trips/$slug' params={{ slug }}>{PLACES[slug]}</Link>
  );
}

export function SiteHeader({ children }: { children?: ReactNode }) {
  return (
    <header className='site-header'>
      <Link to='/' className='site-home' aria-label={`${config.name}, home`}><Wordmark /></Link>
      {children ?? (
        <nav aria-label='Trips' className='site-nav'>
          <SampleLinks />
        </nav>
      )}
      <div className='site-actions'>
        <Link to='/dashboard' className='quiet-link'>My trips</Link>
        <Link to='/new' className='btn btn-go'>Plan a trip</Link>
      </div>
    </header>
  );
}

export function SiteFooter({ credits }: { credits?: ReactNode }) {
  return (
    <footer className='site-footer'>
      <div className='site-footer-row'>
        <div>
          <Wordmark />
          <p>{config.tagline}. Day fit, order, and offers are worked out by rules, not AI. Travel times are estimates, never a timetable.</p>
        </div>
        <nav aria-label='Footer'>
          <SampleLinks />
          <Link to='/new'>Plan a trip</Link>
          <Link to='/dashboard'>My trips</Link>
        </nav>
        <PoweredBy />
      </div>
      {credits}
    </footer>
  );
}

export function PoweredBy() {
  return (
    <a href='https://layerwise.app' target='_blank' rel='noopener noreferrer' className='powered'>
      <img src='https://layerwise.app/powered-by.png' alt='Powered by Layerwise' width={174} height={28} loading='lazy' />
    </a>
  );
}
