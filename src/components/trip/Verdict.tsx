import { useMemo } from 'react';
import type { DayPlan } from '~/lib/trip/schedule';
import { clockAt, duration, weekday } from '~/lib/trip/time';
import { tooMuch, type Offer } from '~/lib/trip/toomuch';
import type { TripDoc } from '~/lib/trip/types';

/** The honest answer. Rules only, and it says so. */
export function Verdict({ doc, plan, onOffer, heading: Heading = 'h2' }: { doc: TripDoc; plan: DayPlan; onOffer?: (offer: Offer) => void; heading?: 'h2' | 'h3' }) {
  const verdict = useMemo(() => tooMuch(doc, plan.day.id), [doc, plan.day.id]);
  const day = weekday(plan.day.date);
  if (!plan.items.length)
    return (
      <section className='verdict'>
        <Heading>{day} is still empty</Heading>
        <p>Put a place on it and this line will tell you if the day works.</p>
      </section>
    );
  if (!verdict) {
    const spare = Math.round((plan.limitAt - plan.endAt) / 60000);
    return (
      <section className='verdict' data-ok=''>
        <Heading><span>Can we really do all that on {day}?</span> Yes, by {clockAt(plan.endAt, plan.items.at(-1)!.stop.tz)}.</Heading>
        <p>{spare > 0 ? `About ${duration(spare)} to spare.` : 'With nothing to spare.'} {plan.walking ? `About ${duration(plan.walking)} on foot.` : ''}</p>
      </section>
    );
  }
  const { costliest: c } = verdict;
  return (
    <section className='verdict' data-bad='' aria-live='polite'>
      <Heading><span>Can we really do all that on {day}?</span> No. {duration(verdict.over)} too much.</Heading>
      <p>
        {verdict.reasons[0]}{' '}
        {c && <>What costs the most is <strong>{c.stop.name}</strong>: {duration(c.visit)} there{c.detour >= 5 ? ` and about ${duration(c.detour)} of extra travel` : ''}.</>}
      </p>
      {onOffer && verdict.offers.length > 0 && (
        <ul className='offers'>
          {verdict.offers.map((o) => (
            <li key={o.title}>
              <button type='button' onClick={() => onOffer(o)}><strong>{o.title}</strong><span>{o.detail}</span></button>
            </li>
          ))}
        </ul>
      )}
      {!verdict.offers.length && <p>No single change fixes this. Everything here is starred, booked, or fixed, so talk to each other.</p>}
      <p className='fine'>Worked out by rules from your times and rough distances. No AI.</p>
    </section>
  );
}
