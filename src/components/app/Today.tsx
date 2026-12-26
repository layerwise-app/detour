import { useMemo, useState } from 'react';
import { useNow, useTrip } from '~/client/use-trip';
import { VERB } from '~/components/ribbon/Ribbon';
import { distanceText, compassWord } from '~/lib/trip/geo';
import { contextOf, planDay, stopsOf, type Timed } from '~/lib/trip/schedule';
import { clockAt, daysBetween, duration, localDate, toUtc, weekday } from '~/lib/trip/time';
import { byDate, dayName } from './words';

/** The next thing and nothing else, in type you can read in the sun. Needs no connection. */
export function Today() {
  const { doc } = useTrip();
  const real = useNow();
  const days = useMemo(() => byDate(doc.days), [doc.days]);
  const ctx = useMemo(() => contextOf(doc), [doc]);
  const plans = useMemo(() => days.map((d) => planDay(d, stopsOf(doc, d.id), ctx)), [days, doc, ctx]);
  const [look, setLook] = useState<{ dayId: string; min: number } | null>(null);
  const [ahead, setAhead] = useState(0);

  const tzOf = (i: number) => plans[i]?.items[0]?.stop.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  // A night train still belongs to the day it left on.
  const running = plans.findIndex((p, i) => localDate(real, tzOf(i)) === p.day.date || (p.items.length > 0 && real >= p.startAt && real < p.endAt));
  const index = look ? days.findIndex((d) => d.id === look.dayId) : running;
  const plan = plans[index];
  const now = look && plan ? toUtc(plan.day.date, look.min, tzOf(index)) : real;

  const preview = days.length > 0 && (
    <details className='today-look' open={look !== null || undefined}>
      <summary>Look at another day or hour</summary>
      <div className='row'>
        <label className='field'><span className='label'>Day</span>
          <select className='input' value={look?.dayId ?? days[Math.max(0, running)]!.id} onChange={(e) => { setAhead(0); setLook({ dayId: e.target.value, min: look?.min ?? 480 }); }}>
            {days.map((d) => <option key={d.id} value={d.id}>{dayName(d.date)}</option>)}
          </select>
        </label>
        <label className='field'><span className='label'>Clock: {look ? clockAt(now, tzOf(index)) : 'now'}</span>
          <input type='range' min={300} max={1435} step={5} value={look?.min ?? 480} onChange={(e) => { setAhead(0); setLook({ dayId: look?.dayId ?? days[Math.max(0, running)]!.id, min: Number(e.target.value) }); }} />
        </label>
      </div>
      {look && <button type='button' className='text-btn' onClick={() => { setLook(null); setAhead(0); }}>Back to right now</button>}
    </details>
  );

  if (!plan) {
    const first = days[0];
    const wait = first ? daysBetween(localDate(real, tzOf(0)), first.date) : 0;
    const over = days.length > 0 && wait <= 0 && localDate(real, tzOf(0)) > days.at(-1)!.date;
    return (
      <main className='today'>
        <h1 className='today-big'>{!first ? 'No days yet' : over ? 'The trip is over' : wait > 0 ? `${wait} ${wait === 1 ? 'day' : 'days'} to go` : 'Nothing today'}</h1>
        <p className='today-way'>{!first ? 'Add a day to the plan first.' : over ? 'People with the reader link see the photos first now.' : `${dayName(first.date)} is the first day. On the trip, this page shows the next stop and when to leave.`}</p>
        {preview}
      </main>
    );
  }

  const { items } = plan;
  const next = items.findIndex((i) => i.startAt > now);
  const at = (next < 0 ? items.length : next) + ahead;
  const item = items[at];
  const here = items[at - 1];
  return (
    <main className='today'>
      <p className='today-day'>{weekday(plan.day.date)}, {clockAt(now, here?.stop.tz ?? tzOf(index))}{look ? ', a look ahead' : ''}</p>
      {item ? <Next item={item} here={here} now={now} looking={ahead > 0} /> : (
        <>
          <h1 className='today-big'>{items.length ? 'That was the day' : 'Nothing planned'}</h1>
          <p className='today-way'>{items.length ? `Last stop: ${items.at(-1)!.stop.name}.` : 'The strip for today is empty.'}</p>
        </>
      )}
      <div className='today-steps'>
        {ahead > 0 && <button type='button' className='btn' onClick={() => setAhead(ahead - 1)}>Back</button>}
        {item && at < items.length - 1 && <button type='button' className='btn' onClick={() => setAhead(ahead + 1)}>And after that?</button>}
      </div>
      {items.length > at + 1 && (
        <ol className='today-later' aria-label='Later today'>
          {items.slice(at + 1).map((i) => <li key={i.stop.id}><b>{clockAt(i.startAt, i.stop.tz)}</b> {i.stop.name}</li>)}
        </ol>
      )}
      {preview}
    </main>
  );
}

function Next({ item, here, now, looking }: { item: Timed; here?: Timed; now: number; looking: boolean }) {
  const { stop, leg } = item;
  const ride = leg?.transport;
  // Waiting is better done where you are than at a locked door.
  const leaveAt = leg ? (ride ? leg.leaveAt : Math.max(leg.leaveAt, item.startAt - leg.minutes * 60000)) : item.startAt;
  const tz = here?.stop.tz ?? stop.tz;
  const mins = Math.round((leaveAt - now) / 60000);
  const moves = leg && leg.meters >= 30;
  return (
    <>
      <p className='today-label'>{looking ? 'Later' : 'Next'}</p>
      <h1 className='today-big'>{stop.name}</h1>
      <p className='today-leave' data-now={!looking && mins <= 0 ? '' : undefined}>
        <span>{ride ? 'Departs' : moves ? 'Leave at' : 'From'}</span> <strong>{clockAt(leaveAt, tz)}</strong>
        {!looking && <em>{mins > 0 ? `in ${duration(mins)}` : 'now'}</em>}
      </p>
      {moves && (
        <div className='today-go'>
          <svg viewBox='0 0 60 60' width='76' height='76' role='img' aria-label={`Head ${compassWord(leg.heading)}`}>
            <circle cx='30' cy='30' r='28' fill='none' stroke='var(--ink)' strokeWidth='2' />
            <text x='30' y='11' textAnchor='middle' className='today-n'>N</text>
            <path d='M30 12L41 45L30 38L19 45Z' fill='var(--route)' transform={`rotate(${leg.heading} 30 30)`} />
          </svg>
          <p className='today-way'>
            <strong>{ride ? ride.name : `${VERB[leg.mode]} about ${duration(leg.minutes)}`}</strong>
            {ride ? `${ride.fromName || here?.stop.name} to ${ride.toName || stop.name}. Arrives ${clockAt(leg.arriveAt, ride.toTz)}.` : `${distanceText(leg.meters)} ${compassWord(leg.heading)} in a straight line`}
            {ride?.booking && <span>Booking {ride.booking}</span>}
          </p>
        </div>
      )}
      <p className='today-there'>
        <strong>{clockAt(item.startAt, stop.tz)} to {clockAt(item.endAt, stop.tz)}</strong>
        {stop.address && <span>{stop.address}</span>}
        {stop.note && <span>{stop.note}</span>}
      </p>
      <a className='btn' href={`https://www.openstreetmap.org/?mlat=${stop.lat}&mlon=${stop.lng}#map=17/${stop.lat}/${stop.lng}`} target='_blank' rel='noopener noreferrer'>Open the spot on a map</a>
    </>
  );
}
