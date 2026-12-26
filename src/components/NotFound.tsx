import { Link } from '@tanstack/react-router';
import { SiteFooter, SiteHeader } from '~/components/site/Frame';

export function NotFound({ children }: { children?: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className='lost'>
        <LostRoad />
        <h1>No road here</h1>
        <p>{children || 'This page does not exist, or the link to it was turned off.'}</p>
        <p><Link to='/' className='btn'>Back to a trip that worked</Link></p>
      </main>
      <SiteFooter />
    </>
  );
}

export function LostRoad() {
  return (
    <svg viewBox='0 0 160 190' width='160' height='190' aria-hidden='true'>
      <path d='M20 188L26 128L20 66L26 4H136L130 66L136 128L130 188Z' fill='var(--paper)' stroke='var(--ink)' strokeWidth='1.5' />
      <path d='M26 128L20 66H130L136 128Z' fill='var(--fold-soft)' />
      <path d='M76 188V150C76 120 98 118 96 92' fill='none' stroke='var(--route)' strokeWidth='7' />
      <path d='M96 92C94 72 80 64 74 44' fill='none' stroke='var(--ink)' strokeWidth='1.5' strokeDasharray='2 6' />
    </svg>
  );
}
