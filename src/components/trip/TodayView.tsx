import type { ReactNode } from 'react';
import { VERB } from '~/components/ribbon/Ribbon';
import { compassWord, distanceText } from '~/lib/trip/geo';
import type { DayPlan, Timed } from '~/lib/trip/schedule';
import { clockAt, duration, weekday } from '~/lib/trip/time';
import { aboard, leaveAt, nextIndex } from '~/lib/trip/today';

/** The next thing and nothing else, in type you can read in the sun. */
export function TodayView({ plan, now, ahead = 0, remark = '', heading: H = 'h1', hidden = false, children }: { plan: DayPlan; now: number; ahead?: number; remark?: string; /** Places to stay are only roughly where they are drawn, so nothing may be measured from them. */ hidden?: boolean; heading?: 'h1' | 'h3'; children?: ReactNode }) {
  const { items } = plan;
  const at = nextIndex(items, now) + ahead;
  const item = items[at];
  const here = items[at - 1];
  const tz = (here ?? items[0])?.stop.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <>
      <p className='today-day'>{weekday(plan.day.date)}, {clockAt(now, tz)}{remark}</p>
      {item ? <Next item={item} here={here} now={now} looking={ahead > 0} heading={H} hidden={hidden} /> : (
        <>
          <H className='today-big'>{items.length ? 'That was the day' : 'Nothing planned'}</H>
          <p className='today-way'>{items.length ? `Last stop: ${items.at(-1)!.stop.name}.` : 'The strip for today is empty.'}</p>
        </>
      )}
      {children}
      {items.length > at + 1 && (
        <ol className='today-later' aria-label='Later today'>
          {items.slice(at + 1).map((i) => <li key={i.stop.id}><b>{clockAt(i.startAt, i.stop.tz)}</b> {i.stop.name}</li>)}
        </ol>
      )}
    </>
  );
}

const whole = (minutes: number) => duration(minutes).replaceAll(' ', '\u00a0');

function Next({ item, here, now, looking, heading: H, hidden }: { item: Timed; here?: Timed; now: number; looking: boolean; heading: 'h1' | 'h3'; hidden: boolean }) {
  const { stop, leg } = item;
  const ride = leg?.transport;
  const riding = !looking && aboard(item, now);
  const leaves = leaveAt(item);
  const due = riding ? leg!.arriveAt : leaves;
  const mins = Math.round((due - now) / 60000);
  const vague = hidden && (stop.kind === 'stay' || here?.stop.kind === 'stay');
  const moves = leg && leg.meters >= 30;
  return (
    <>
      <p className='today-label'>{looking ? 'Later' : riding ? 'On the way' : 'Next'}</p>
      <H className='today-big'>{stop.name}</H>
      <p className='today-leave' data-now={!looking && mins <= 0 ? '' : undefined}>
        <span>{riding ? 'Arrives' : ride ? 'Departs' : moves ? 'Leave at' : 'From'}</span> <strong>{clockAt(due, riding ? riding.toTz : here?.stop.tz ?? stop.tz)}</strong>
        {!looking && <em>{mins > 0 ? `in ${duration(mins)}` : 'now'}</em>}
      </p>
      {moves && (
        <div className='today-go'>
          {!vague && <svg viewBox='0 0 60 60' width='76' height='76' role='img' aria-label={`Head ${compassWord(leg.heading)}`}>
            <circle cx='30' cy='30' r='28' fill='none' stroke='var(--ink)' strokeWidth='2' />
            <text x='30' y='11' textAnchor='middle' className='today-n'>N</text>
            <path d='M30 12L41 45L30 38L19 45Z' fill='var(--route)' transform={`rotate(${leg.heading} 30 30)`} />
          </svg>}
          <p className='today-way'>
            <strong>{ride ? ride.name : `${VERB[leg.mode]} about ${whole(leg.minutes)}`}</strong>
            {ride ? `${ride.fromName || here?.stop.name} to ${ride.toName || stop.name}. ${riding ? `Left ${clockAt(leg.leaveAt, ride.fromTz)}.` : `Arrives ${clockAt(leg.arriveAt, ride.toTz)}.`}` : vague ? 'Only the people on the trip see the address.' : `${distanceText(leg.meters)} ${compassWord(leg.heading)} in a straight line`}
            {ride?.booking && <span>Booking {ride.booking}</span>}
            {ride?.note && <span>{ride.note}</span>}
          </p>
        </div>
      )}
      <p className='today-there'>
        <strong>{clockAt(item.startAt, stop.tz)} to {clockAt(item.endAt, stop.tz)}</strong>
        {stop.address && <span>{stop.address}</span>}
        {stop.note && <span>{stop.note}</span>}
      </p>
      {!(hidden && stop.kind === 'stay') && <a className='btn' href={`https://www.openstreetmap.org/?mlat=${stop.lat}&mlon=${stop.lng}#map=17/${stop.lat}/${stop.lng}`} target='_blank' rel='noopener noreferrer'>Open the spot on a map</a>}
    </>
  );
}
