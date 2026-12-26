import { useMemo, useState } from 'react';
import { useNow, useTrip } from '~/client/use-trip';
import { TodayView } from '~/components/trip/TodayView';
import { contextOf, planDay, stopsOf } from '~/lib/trip/schedule';
import { clock, clockAt, daysBetween, localDate, toUtc } from '~/lib/trip/time';
import { nextIndex, stepOn } from '~/lib/trip/today';
import { byDate, dayName } from './words';

type Look = { dayId: string; min: number };

/** What comes next, now or at an hour someone picks. Needs no connection. */
export function Today() {
  const { doc } = useTrip();
  const real = useNow();
  const days = useMemo(() => byDate(doc.days), [doc.days]);
  const ctx = useMemo(() => contextOf(doc), [doc]);
  const plans = useMemo(() => days.map((d) => planDay(d, stopsOf(doc, d.id), ctx)), [days, doc, ctx]);
  /** Undefined until someone picks an hour or goes back to now. */
  const [chosen, setChosen] = useState<Look | null>();
  const [ahead, setAhead] = useState(0);
  const go = (to: Look | null) => {
    setAhead(0);
    setChosen(to);
  };

  const tzOf = (i: number) => plans[i]?.items[0]?.stop.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  // A night train still belongs to the day it left on.
  const running = plans.findIndex((p, i) => localDate(real, tzOf(i)) === p.day.date || (p.items.length > 0 && real >= p.startAt && real < p.endAt));
  const over = running < 0 && days.length > 0 && localDate(real, tzOf(days.length - 1)) > days.at(-1)!.date;
  // A finished trip can name a moment worth showing, as the samples do.
  const { moment } = doc.trip;
  const momentDay = over && moment ? days.find((d) => d.date === moment.date) : undefined;
  const shown: Look | null = momentDay ? { dayId: momentDay.id, min: moment!.min } : null;
  const look = chosen === undefined ? shown : chosen;
  const index = look ? days.findIndex((d) => d.id === look.dayId) : running;
  const plan = plans[index];
  const now = look && plan ? toUtc(plan.day.date, look.min, tzOf(index)) : real;
  const picked = look?.dayId ?? days[Math.max(0, running)]?.id ?? '';

  const picker = days.length > 0 && (
    <details className='today-look' open={(look !== null && chosen !== undefined) || undefined}>
      <summary>Look at another day or hour</summary>
      <div className='row'>
        <label className='field'><span className='label'>Day</span>
          <select className='input' value={picked} onChange={(e) => go({ dayId: e.target.value, min: look?.min ?? 480 })}>
            {days.map((d) => <option key={d.id} value={d.id}>{dayName(d.date)}</option>)}
          </select>
        </label>
        <label className='field'><span className='label'>Clock: {look ? clockAt(now, tzOf(index)) : 'now'}</span>
          <input type='range' min={300} max={1435} step={5} value={look?.min ?? 480} onChange={(e) => go({ dayId: picked, min: Number(e.target.value) })} />
        </label>
      </div>
      {look && <button type='button' className='text-btn' onClick={() => go(null)}>Back to right now</button>}
    </details>
  );

  if (!plan) {
    const first = days[0];
    const wait = first ? daysBetween(localDate(real, tzOf(0)), first.date) : 0;
    return (
      <main className='today'>
        <h1 className='today-big'>{!first ? 'No days yet' : over ? 'The trip is over' : wait > 0 ? `${wait} ${wait === 1 ? 'day' : 'days'} to go` : 'Nothing today'}</h1>
        <p className='today-way'>{!first ? 'Add a day to the plan first.' : over ? 'People with the reader link see the photos first now.' : `${dayName(first.date)} is the first day. On the trip, this page shows the next stop and when to leave.`}</p>
        {shown && <div className='today-steps'><button type='button' className='btn' onClick={() => go(shown)}>Show {dayName(moment!.date)}, {clock(moment!.min)}</button></div>}
        {picker}
      </main>
    );
  }

  const { items } = plan;
  const at = nextIndex(items, now) + ahead;
  const later = look && stepOn(items, now);
  return (
    <main className='today'>
      {look && look.dayId === shown?.dayId && (
        <p className='today-note'>This trip is over, so Today opens on a moment from it: {dayName(moment!.date)}, {clock(moment!.min)}. During a trip, it follows the real clock.</p>
      )}
      <TodayView plan={plan} now={now} ahead={ahead} remark={look && !shown ? ', a look ahead' : ''}>
        <div className='today-steps'>
          {look ? (
            <>
              {later && <button type='button' className='btn btn-go' onClick={() => go({ dayId: look.dayId, min: look.min + Math.round((later - now) / 60000) })}>Next stop</button>}
              {!later && items.length > 0 && <button type='button' className='btn' onClick={() => go(shown ?? { dayId: look.dayId, min: 480 })}>Start over</button>}
            </>
          ) : (
            <>
              {ahead > 0 && <button type='button' className='btn' onClick={() => setAhead(ahead - 1)}>Back</button>}
              {at < items.length - 1 && <button type='button' className='btn' onClick={() => setAhead(ahead + 1)}>And after that?</button>}
            </>
          )}
        </div>
      </TodayView>
      {picker}
    </main>
  );
}
