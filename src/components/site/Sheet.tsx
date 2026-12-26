import type { ReactNode } from 'react';
import { SAMPLE_WIDTHS } from '~/components/trip/Picture';
import { SiteFooter, SiteHeader } from './Frame';

/** A quiet page with 1 photo: accounts, invitations, a new trip. */
export function Sheet({ title, children, photo }: { title: string; children: ReactNode; photo: { name: string; place: string; alt: string; focus?: string } }) {
  return (
    <>
      <SiteHeader />
      <div className='sheet'>
        <main className='sheet-main'><h1>{title}</h1>{children}</main>
        <figure className='sheet-photo'>
          <img src={`/photos/${photo.name}-960.webp`} srcSet={SAMPLE_WIDTHS.map((w) => `/photos/${photo.name}-${w}.webp ${w}w`).join(', ')} sizes='(min-width: 860px) 50vw, 100vw' alt={photo.alt} style={{ objectPosition: photo.focus }} />
          <figcaption className='place-name'>{photo.place}</figcaption>
        </figure>
      </div>
      <SiteFooter />
    </>
  );
}
