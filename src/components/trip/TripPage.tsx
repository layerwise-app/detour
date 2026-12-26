import { useMemo, useState, type CSSProperties } from 'react';
import { Link } from '@tanstack/react-router';
import { MiniRibbon, Ribbon, SIZES, StarShape } from '~/components/ribbon/Ribbon';
import { TripMap } from '~/components/map/TripMap';
import { useWide } from '~/client/use-wide';
import { layoutRibbon, spread } from '~/lib/ribbon';
import { moveOps, offerOps, placeOps } from '~/lib/trip/edit';
import { applyOp, RuleError, type Op } from '~/lib/trip/ops';
import { contextOf, planDay, stopsOf } from '~/lib/trip/schedule';
import { clockAt, dateRange, duration, shortDate, weekday } from '~/lib/trip/time';
import { tooMuch } from '~/lib/trip/toomuch';
import type { Day, Idea, Photo, TripDoc } from '~/lib/trip/types';
import { Headline } from './Headline';
import { Picture } from './Picture';
import { Tally } from './Tally';
import { TodayDemo } from './TodayDemo';
import { Verdict } from './Verdict';

/**
 * A finished trip, read like a map plate: every day a strip, everything else
 * beside the hour it happened. Visitors can pull at the strips; nothing they
 * do leaves their browser.
 */
export function TripPage({ doc: original, token, hero, onKeep }: { doc: TripDoc; token?: string; hero?: string; onKeep?: (doc: TripDoc) => void }) {
  const [doc, setDoc] = useState(original);
  const days = useMemo(() => [...original.days].sort((a, b) => (a.date < b.date ? -1 : 1)), [original]);
  const ctx = useMemo(() => contextOf(doc), [doc]);
  const plans = useMemo(() => days.map((d) => planDay(doc.days.find((x) => x.id === d.id) ?? d, stopsOf(doc, d.id), ctx)), [days, doc, ctx]);
  const act = (ops: Op[]) =>
    setDoc((now) => {
      try {
        return ops.reduce((d, op) => applyOp(d, op, { id: '', role: 'planner' }), now);
      } catch (error) {
        if (error instanceof RuleError) return now;
        throw error;
      }
    });
  const { trip } = original;
  const heroPhoto = original.photos.find((p) => p.key === `sample:${hero}`) ?? original.photos[0];
  const live = onKeep && trip.moment ? plans.find((p) => p.day.date === trip.moment!.date) : undefined;
  const people = original.travelers.filter((t) => !t.left);
  const dates = days.length ? dateRange(days[0]!.date, days.at(-1)!.date) : '';

  return (
    <main className='trip'>
      <header className='plate'>
        {heroPhoto && (
          <figure className='plate-photo'>
            <Picture photo={heroPhoto} sizes='100vw' eager token={token} />
            {heroPhoto.caption && <figcaption className='place-name'>{heroPhoto.caption}</figcaption>}
          </figure>
        )}
        <div className='plate-title'>
          {onKeep && <p className='plate-what'>Detour is a group trip planner. You can change this finished sample.</p>}
          <h1><Headline text={trip.name} /></h1>
          <p className='plate-dates'>{dates}</p>
          <p>{trip.summary}</p>
          {trip.finePrint && <p className='fine'>{trip.finePrint}</p>}
        </div>
        <nav className='plate-strips' aria-label='Days' data-few={plans.length <= 6 ? '' : undefined}>
          {plans.map((p, i) => (
            <a key={p.day.id} href={`#day-${i + 1}`} className='plate-strip'>
              <MiniRibbon plan={p} />
              <span><b>{weekday(p.day.date).slice(0, 3)} {shortDate(p.day.date).split(' ')[1]}</b> {p.day.title}</span>
            </a>
          ))}
        </nav>
      </header>

      <section className='crew' aria-labelledby='crew-title'>
        <h2 id='crew-title'>Everyone gets 1 star</h2>
        <p className='crew-lead'>It goes on the thing they will not give up. The plan can bend around it, but nobody drops it without asking them.</p>
        <dl>
          {people.map((t) => {
            const star = original.stars.find((s) => s.travelerId === t.id);
            const place = [...original.stops, ...original.ideas].find((s) => s.id === star?.targetId);
            return (
              <div key={t.id}>
                <dt>{t.name}</dt>
                <dd>{t.about}</dd>
                {place && <dd className='crew-star'><StarShape /> {place.name}</dd>}
              </div>
            );
          })}
        </dl>
      </section>

      {live && <TodayDemo key={live.day.id} plan={live} min={trip.moment!.min} />}

      {days.map((d, i) => (
        <DaySpread key={d.id} n={i + 1} day={plans[i]!.day} doc={doc} act={act} token={token} first={i === 0} skipPhoto={heroPhoto?.id} />
      ))}

      <section className='whole-way' aria-labelledby='map-title'>
        <div className='whole-way-head'>
          <h2 id='map-title'>The whole way</h2>
          <p>{plans.reduce((n, p) => n + p.items.length, 0)} stops. Red dots are walks, solid red is a ride, red and white is a train.</p>
        </div>
        <TripMap plans={plans} calm numbers={false} label={`Map of ${trip.name}`} />
      </section>

      {doc !== original && (
        <div className='sandbox' role='status'>
          <p>You are pulling at a finished trip. Only you can see this.</p>
          <button type='button' className='btn' onClick={() => setDoc(original)}>Put it back</button>
          {onKeep && <button type='button' className='btn btn-go' onClick={() => onKeep(doc)}>Keep it as my trip</button>}
        </div>
      )}
      <Credits photos={original.photos} />
    </main>
  );
}

type Beside =
  | { kind: 'photo'; id: string; photo: Photo; name: string; note: string; by: string; at: number; time: string }
  | { kind: 'note'; id: string; name: string; note: string; by: string; at: number; time: string }
  | { kind: 'cut'; id: 'cut'; at: number };

/** Room the heading takes at the top of the left column. */
const headRoom = (d: Day) => 126 + Math.ceil(d.title.length / 17) * 53 + Math.ceil(d.note.length / 44) * 26;
const lines = (text: string, width: number) => Math.ceil((text.length * 7.1) / width);

function DaySpread({ n, day, doc, act, token, first, skipPhoto }: { n: number; day: Day; doc: TripDoc; act: (ops: Op[]) => void; token?: string; first: boolean; skipPhoto?: string }) {
  const wide = useWide(1120);
  const [picked, setPicked] = useState<string | null>(null);
  const ctx = useMemo(() => contextOf(doc), [doc]);
  const stops = useMemo(() => stopsOf(doc, day.id), [doc, day.id]);
  const plan = useMemo(() => planDay(day, stops, ctx), [day, stops, ctx]);
  const size = wide ? SIZES.read : SIZES.phone;
  const layout = useMemo(() => layoutRibbon(plan, SIZES.read), [plan]);
  const cut = doc.ideas.filter((i) => i.dayId === day.id && i.status === 'dropped');
  const person = (id: string | null) => doc.travelers.find((t) => t.id === id)?.name ?? '';
  const starred = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of doc.stars) m.set(s.targetId, [...(m.get(s.targetId) ?? []), person(s.travelerId)]);
    return m;
    // `person` only reads doc.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);
  const bad = !plan.works;
  const fits = useMemo(() => tooMuch(doc, day.id) === null, [doc, day.id]);

  // Photos and notes sit beside the hour they belong to, on the emptier side.
  const height = Math.max(layout.height, 780);
  const sides = useMemo(() => {
    const knots = new Map(layout.knots.map((k) => [k.id, (k.start + k.end) / 2]));
    const items: Beside[] = plan.items.flatMap((i): Beside[] => {
      const photo = doc.photos.find((p) => p.targetId === i.stop.id && p.id !== skipPhoto);
      const base = { id: i.stop.id, name: i.stop.name, note: i.stop.note, by: person(i.stop.addedBy), at: knots.get(i.stop.id) ?? 0, time: clockAt(i.startAt, i.stop.tz) };
      return photo ? [{ kind: 'photo', photo, ...base }] : i.stop.note ? [{ kind: 'note', ...base }] : [];
    });
    if (cut.length || bad) items.push({ kind: 'cut', id: 'cut', at: height });
    const col = { left: [] as Beside[], right: [] as Beside[] };
    const room = { left: height - headRoom(day), right: height };
    const need = (b: Beside, photoH: number) =>
      b.kind === 'cut' ? (bad ? 330 : 44 + cut.length * 118) : (b.kind === 'photo' ? photoH : 0) + 30 + lines(b.note, 400) * 21 + 18;
    const used = { left: 0, right: 0 };
    for (const b of [...items.filter((b) => b.kind === 'cut'), ...items.filter((b) => b.kind === 'photo'), ...items.filter((b) => b.kind === 'note')]) {
      const h = need(b, 330);
      const to = b.kind === 'cut' ? 'right' : room.left - used.left - h >= room.right - used.right - h ? 'left' : 'right';
      col[to].push(b);
      used[to] += h;
    }
    const place = (list: Beside[], hi: number) => {
      const sorted = list.toSorted((a, b) => a.at - b.at);
      const photos = sorted.filter((b) => b.kind === 'photo').length;
      const fixed = sorted.reduce((s, b) => s + need(b, 0), 0);
      const photoH = photos ? Math.max(200, Math.min(430, (hi - fixed) / photos)) : 0;
      // Notes that would push photos off the page are left to the strip itself.
      const at = spread(sorted.map((b) => ({ at: b.at, size: need(b, photoH) })), 0, hi);
      return sorted.map((b, i) => ({ ...b, y: at[i]! - need(b, photoH) / 2, h: photoH }));
    };
    return { left: place(col.left, room.left), right: place(col.right, room.right) };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, layout, doc, height, bad]);

  const minutesBy = (mode: string) => plan.items.reduce((s, i) => s + (i.leg?.mode === mode ? i.leg.minutes : 0), 0);
  const facts = [
    minutesBy('train') && `${duration(minutesBy('train'))} on trains`,
    minutesBy('car') && `about ${duration(minutesBy('car'))} in the car`,
    minutesBy('flight') && `${duration(minutesBy('flight'))} in the air`,
    plan.walking && `about ${duration(plan.walking)} on foot`
  ].filter(Boolean).slice(0, 2);
  const open = plan.items.find((i) => i.stop.id === picked);

  const cutBlock = (
    <Cut key='cut' ideas={cut} doc={doc} bad={bad} plan={plan} act={act} dayId={day.id} />
  );
  const render = (side: 'left' | 'right') => sides[side].map((b) => (
    <div key={b.id} className={`beside beside-${side} beside-${b.kind}`} style={{ '--y': `${b.y}px`, '--h': `${b.h}px`, order: Math.round(b.at) } as CSSProperties}>
      {b.kind === 'cut' ? cutBlock : (
        <figure>
          {b.kind === 'photo' && (
            <div className='beside-frame'>
              <Picture photo={b.photo} sizes='(min-width: 1120px) 36vw, 100vw' token={token} />
              <span className='place-name'>{b.photo.caption || b.name}</span>
            </div>
          )}
          <figcaption>
            <span className='beside-when'>{b.time}{b.kind === 'note' ? `, ${b.name}` : ''}</span>
            {b.note && <span>{b.note}</span>}
          </figcaption>
        </figure>
      )}
    </div>
  ));

  return (
    <section className='spread' id={`day-${n}`} aria-labelledby={`day-${n}-title`} style={{ '--strip': `${height + 60}px` } as CSSProperties}>
      <header className='spread-head'>
        <p className='spread-date'>Day {n}, {weekday(day.date)} {shortDate(day.date)}</p>
        <h2 id={`day-${n}-title`}><Headline text={day.title} /></h2>
        {day.note && <p>{day.note}</p>}
        <p className='fine'>{facts.length ? `${String(facts[0]).replace(/^a/, 'A')}${facts[1] ? `, ${facts[1]}` : ''}.` : ''}</p>
      </header>
      <div className='spread-strip'>
        <Ribbon
          day={day} stops={stops} ctx={ctx} size={size} starred={starred} selected={picked}
          onSelect={(id) => setPicked(picked === id ? null : id)}
          onMove={(id, index) => act(moveOps(doc, id, day.id, index))}
        />
        {open && (
          <aside className='spread-open'>
            <h3>{open.stop.name}</h3>
            <p>{open.stop.note || 'Nobody wrote anything down here.'}</p>
            <Tally doc={doc} id={open.stop.id} />
          </aside>
        )}
        {first && <Key />}
      </div>
      {render('left')}
      {render('right')}
      <span className='sr-only' role='status'>{fits ? '' : 'This day is now too long.'}</span>
    </section>
  );
}

function Cut({ ideas, doc, bad, plan, act, dayId }: { ideas: Idea[]; doc: TripDoc; bad: boolean; plan: ReturnType<typeof planDay>; act: (ops: Op[]) => void; dayId: string }) {
  if (bad) return <Verdict doc={doc} plan={plan} heading='h3' onOffer={(o) => act(offerOps(doc, dayId, o.change))} />;
  return (
    <div className='cut'>
      <h3>Cut from this day</h3>
      <ul>
        {ideas.map((i) => (
          <li key={i.id}>
            <s>{i.name}</s>
            <Tally doc={doc} id={i.id} />
            <p>{i.droppedBy && <b>{doc.travelers.find((t) => t.id === i.droppedBy)?.name}: </b>}{i.reason}</p>
            <button type='button' className='text-btn' onClick={() => act(placeOps(doc, i.id, dayId))}>Put it back and watch the day</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Key() {
  return (
    <div className='map-key'>
      <h3>How to read a strip</h3>
      <p>Start at the bottom. You always travel up, so the little arrow shows where north went. Height is time.</p>
      <svg viewBox='0 0 320 92' width='320' height='92' role='img' aria-label='Dots are a walk, 1 dot for 2 minutes. Red and white is a drive. Black and white is a train. Yellow is a stop.'>
        <g strokeLinecap='round'>
          <path d='M4 12H54' stroke='var(--route)' strokeWidth='5' strokeDasharray='.1 9' />
          <path d='M4 36H54' stroke='var(--route)' strokeWidth='8' strokeLinecap='butt' /><path d='M4 36H54' stroke='#fff' strokeWidth='3' strokeLinecap='butt' />
          <path d='M4 60H54' stroke='var(--ink)' strokeWidth='7' strokeLinecap='butt' /><path d='M4 60H54' stroke='#fff' strokeWidth='3.5' strokeDasharray='9 9' strokeLinecap='butt' />
        </g>
        <rect x='190' y='4' width='22' height='16' fill='var(--town)' /><path d='M201 4V20' stroke='var(--route)' strokeWidth='6' />
        <path d='M190 36H212' stroke='var(--ink)' strokeWidth='1.5' strokeDasharray='2 5' />
        <path d='M190 60H212' stroke='var(--water)' strokeWidth='9' />
        <g className='key-words'>
          <text x='64' y='17'>1 dot, 2 min on foot</text><text x='64' y='41'>By car</text><text x='64' y='65'>By train</text>
          <text x='222' y='17'>A stop</text><text x='222' y='41'>Waiting</text><text x='222' y='65'>Water</text>
        </g>
      </svg>
      <p>Drag a yellow stop up or down. The road and the clock follow.</p>
    </div>
  );
}

export function Credits({ photos }: { photos: Photo[] }) {
  const credited = photos.filter((p) => p.credit);
  if (!credited.length) return null;
  return (
    <details className='credits'>
      <summary>Photo credits</summary>
      <ul>{credited.map((p) => <li key={p.id}>{p.caption || p.alt}: {p.credit}</li>)}</ul>
    </details>
  );
}

export function OtherTrips({ trips }: { trips: { slug: string; to: string; name: string; summary: string; photo: Photo | null; dates: string }[] }) {
  return (
    <section className='others' aria-labelledby='others-title'>
      <h2 id='others-title'>2 more, by people who also disagreed</h2>
      <div>
        {trips.map((t) => (
          <Link key={t.slug} to={t.to as '/'} className='other'>
            {t.photo && <Picture photo={t.photo} sizes='(min-width: 900px) 60vw, 100vw' />}
            <span className='other-words'><span className='other-name'><Headline text={t.name} /></span><span>{t.dates}. {t.summary}</span></span>
          </Link>
        ))}
      </div>
    </section>
  );
}

