import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useTrip } from '~/client/use-trip';
import { Ribbon, SIZES } from '~/components/ribbon/Ribbon';
import { contextOf, planDay, stopsOf } from '~/lib/trip/schedule';
import { clock, clockAt, duration, longDate, weekday } from '~/lib/trip/time';
import { byDate, nameOf } from './words';

const PAPER = 800;

/** 1 day on each page, letter or A4. */
export function Print() {
  const { doc } = useTrip();
  const ctx = useMemo(() => contextOf(doc), [doc]);
  const starred = useMemo(() => new Map(doc.stars.map((s) => [s.targetId, doc.stars.filter((x) => x.targetId === s.targetId).map((x) => nameOf(doc, x.travelerId))])), [doc]);
  return (
    <div className='print'>
      <div className='print-bar'><Link to='/t/$tripId/files' params={{ tripId: doc.trip.id }} className='text-btn'>Back</Link><button type='button' className='btn btn-go' onClick={() => window.print()}>Print {doc.days.length} {doc.days.length === 1 ? 'page' : 'pages'}</button></div>
      {byDate(doc.days).map((day, i) => {
        const stops = stopsOf(doc, day.id);
        const plan = planDay(day, stops, ctx);
        const minutes = (Math.max(plan.limitAt, plan.endAt) - plan.startAt) / 60000;
        const size = { ...SIZES.print, scale: Math.min(SIZES.print.scale, (PAPER - (plan.works ? 0 : 200)) / minutes) };
        const stays = doc.stays.filter((s) => s.checkIn <= day.date && day.date < s.checkOut);
        const rides = plan.items.flatMap((x) => (x.leg?.transport ? [x.leg.transport] : []));
        return (
          <section key={day.id} className='print-page'>
            <header><p>{doc.trip.name}, day {i + 1}</p><h2>{day.title || weekday(day.date)}</h2><p>{weekday(day.date)}, {longDate(day.date)}. About {duration(plan.walking)} on foot.</p></header>
            <div className='print-cols'>
              <Ribbon day={day} stops={stops} ctx={ctx} size={size} starred={starred} />
              <div className='print-notes'>
                {day.note && <p>{day.note}</p>}
                {rides.map((r) => <p key={r.id}><b>{r.name}</b><br />{clock(r.departMin)} {r.fromName} to {clock(r.arriveMin)} {r.toName}{r.booking && <><br />Booking {r.booking}</>}</p>)}
                {plan.items.filter((x) => x.stop.note || x.stop.address).toReversed().map((x) => <p key={x.stop.id}><b>{clockAt(x.startAt, x.stop.tz)} {x.stop.name}</b>{x.stop.address && <><br />{x.stop.address}</>}{x.stop.note && <><br />{x.stop.note}</>}</p>)}
                {stays.map((s) => <p key={s.id}><b>Tonight: {s.name}</b>{s.address && <><br />{s.address}</>}{s.booking && <><br />Booking {s.booking}</>}</p>)}
              </div>
            </div>
            <footer>Times on foot and by road are estimates. Map data © OpenStreetMap contributors.</footer>
          </section>
        );
      })}
    </div>
  );
}
