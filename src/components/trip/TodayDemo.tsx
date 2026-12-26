import { useRef, useState } from 'react';
import { MiniRibbon } from '~/components/ribbon/Ribbon';
import type { DayPlan } from '~/lib/trip/schedule';
import { clock, clockAt, shortDate, toUtc, weekday } from '~/lib/trip/time';
import { stepOn } from '~/lib/trip/today';
import { TodayView } from './TodayView';

/** Today on a phone, at a moment of a finished trip. The visitor moves the clock. */
export function TodayDemo({ plan, min }: { plan: DayPlan; min: number }) {
  const tz = plan.items[0]?.stop.tz ?? 'UTC';
  const start = toUtc(plan.day.date, min, tz);
  const [now, setNow] = useState(start);
  const then = stepOn(plan.items, now);
  const next = useRef<HTMLButtonElement>(null);
  const restart = () => {
    setNow(start);
    next.current?.focus();
  };
  return (
    <section className='on-day' aria-labelledby='on-day-title'>
      <div className='on-day-words'>
        <h2 id='on-day-title'>On the day, only what comes next</h2>
        <p>During the trip, everyone opens Today on their phone: the next stop, when to leave, and which way. It keeps working without a connection.</p>
        <p>Here it is {weekday(plan.day.date)}, {shortDate(plan.day.date)}, at {clock(min)}. Press &ldquo;Next stop&rdquo; and the clock moves on.</p>
      </div>
      <div className='on-day-phone'>
        <div className='phone' role='region' aria-label='Today, on a phone' tabIndex={0} key={now}>
          <p className='phone-bar' aria-hidden='true'><span>{clockAt(now, tz)}</span><span>No connection</span></p>
          <div className='today' aria-live='polite'><TodayView plan={plan} now={now} heading='h3' hidden /></div>
        </div>
        <div className='on-day-steps'>
          <button type='button' className='btn btn-go' ref={next} onClick={() => (then ? setNow(then) : restart())}>{then ? 'Next stop' : 'Start over'}</button>
          {then && now !== start && <button type='button' className='btn' onClick={restart}>Start over</button>}
        </div>
      </div>
      <div className='on-day-strip'>
        <MiniRibbon plan={plan} now={now} />
        <p>The same {weekday(plan.day.date)} on its strip. The black line is the clock.</p>
      </div>
    </section>
  );
}
