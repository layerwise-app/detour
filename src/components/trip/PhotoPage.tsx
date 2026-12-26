import { useMemo } from 'react';
import type { Photo, TripDoc } from '~/lib/trip/types';
import { dateRange, shortDate, weekday } from '~/lib/trip/time';
import { Headline } from './Headline';
import { Picture } from './Picture';

/** The trip, afterwards: photos in the order they happened, each at its own size. */
export function PhotoPage({ doc, token, onOpen, bare }: { doc: TripDoc; token?: string; onOpen?: (id: string) => void; bare?: boolean }) {
  const groups = useMemo(() => {
    const days = [...doc.days].sort((a, b) => (a.date < b.date ? -1 : 1));
    const pos = new Map(doc.stops.map((s) => [s.id, s]));
    const dayOf = (p: Photo) => pos.get(p.targetId ?? '')?.dayId ?? p.dayId ?? doc.ideas.find((i) => i.id === p.targetId)?.dayId ?? null;
    const order = (p: Photo) => pos.get(p.targetId ?? '')?.pos ?? 1e9;
    const by = (id: string | null) => doc.photos.filter((p) => dayOf(p) === id).sort((a, b) => order(a) - order(b));
    return [...days.map((d) => ({ day: d, photos: by(d.id) })), { day: null, photos: by(null) }].filter((g) => g.photos.length);
  }, [doc]);
  const dates = doc.days.map((d) => d.date).sort();
  const body = groups.map(({ day, photos }) => (
    <section key={day?.id ?? 'rest'} className='roll' aria-label={day ? weekday(day.date) : 'More photos'}>
      <h2>{day ? <><span className='spread-date'>{weekday(day.date)} {shortDate(day.date)}</span>{day.title}</> : 'And also'}</h2>
      <div className='roll-photos'>
        {photos.map((p) => {
          const ratio = p.width / p.height;
          const place = [...doc.stops, ...doc.ideas].find((s) => s.id === p.targetId);
          return (
            <figure key={p.id} style={{ flexGrow: ratio, flexBasis: `${Math.round(ratio * 300)}px` }}>
              <Picture photo={p} sizes='(min-width: 900px) 60vw, 100vw' token={token} />
              <figcaption>
                <span className='place-name'>{p.caption || place?.name}</span>
                {onOpen && <button type='button' className='text-btn' onClick={() => onOpen(p.id)}>Change</button>}
              </figcaption>
            </figure>
          );
        })}
      </div>
    </section>
  ));
  if (bare) return body;
  return (
    <main className='trip'>
      <header className='roll-head'>
        <h1><Headline text={doc.trip.name} /></h1>
        <p className='plate-dates'>{dates.length ? dateRange(dates[0]!, dates.at(-1)!) : ''}</p>
        <p>{doc.trip.summary}</p>
        <p>{doc.travelers.filter((t) => !t.left).map((t) => t.name).join(', ')}</p>
      </header>
      {body}
    </main>
  );
}
