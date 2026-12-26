import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { config } from '~/config';
import { useTrip } from '~/client/use-trip';
import { useWide } from '~/client/use-wide';
import { TripMap } from '~/components/map/TripMap';
import { indexAt, Ribbon, SIZES, StarShape, type Drag } from '~/components/ribbon/Ribbon';
import { Tally } from '~/components/trip/Tally';
import { Verdict } from '~/components/trip/Verdict';
import { dropOps, moveOps, offerOps, placeOps } from '~/lib/trip/edit';
import { asStop, starredBy } from '~/lib/trip/ops';
import { contextOf, planDay, stopsOf, type DayPlan } from '~/lib/trip/schedule';
import { addDays, shortDate, weekday } from '~/lib/trip/time';
import type { Idea } from '~/lib/trip/types';
import { AddPlace, type Spot } from './AddPlace';
import { DayHead } from './DayTools';
import { PlaceEditor } from './PlaceEditor';
import { Dialog, Field } from './ui';
import { Votes } from './Votes';
import { byDate, nameOf } from './words';

type Held = { id: string; name: string; x: number; y: number; index: number | null; day: string | null };

export function Planner({ date, onDate }: { date?: string; onDate: (date: string) => void }) {
  const trip = useTrip();
  const { doc, act, me, planner } = trip;
  const wide = useWide(1120);
  const days = useMemo(() => byDate(doc.days), [doc.days]);
  const today = new Date().toLocaleDateString('en-CA');
  const day = days.find((d) => d.date === date) ?? days.find((d) => d.date === today) ?? days[0];
  const ctx = useMemo(() => contextOf(doc), [doc]);
  const plans = useMemo(() => new Map(days.map((d) => [d.id, planDay(d, stopsOf(doc, d.id), ctx)])), [days, doc, ctx]);
  const stops = useMemo(() => (day ? stopsOf(doc, day.id) : []), [doc, day]);
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState<'strip' | 'map' | 'ideas'>('strip');
  const [spot, setSpot] = useState<Spot | null>(null);
  const [picking, setPicking] = useState(false);
  const [held, setHeld] = useState<Held | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [dropping, setDropping] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const edge = useRef(0);
  const size = wide ? SIZES.desk : SIZES.phone;
  const starred = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of doc.stars) m.set(s.targetId, [...(m.get(s.targetId) ?? []), nameOf(doc, s.travelerId)]);
    return m;
  }, [doc]);
  const place = [...doc.stops, ...doc.ideas].find((p) => p.id === picked);
  const plan = day && plans.get(day.id);
  const overBy = plan?.over ?? 0;

  // Mornings are at the bottom, so that is where a strip opens. A fold shows itself first.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = overBy ? 0 : el.scrollHeight;
    // Only when another day opens.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [day?.id, wide]);

  // Holding something near the edge scrolls the strip.
  const moving = held !== null || over !== null;
  useEffect(() => {
    if (!moving) return;
    let frame = 0;
    const roll = () => {
      if (edge.current) (wide ? scroller.current : document.scrollingElement)?.scrollBy(0, edge.current);
      frame = requestAnimationFrame(roll);
    };
    frame = requestAnimationFrame(roll);
    return () => {
      cancelAnimationFrame(frame);
      edge.current = 0;
    };
  }, [moving, wide]);

  const tell = (id: string, dayId: string) => {
    const d = days.find((x) => x.id === dayId);
    const name = [...doc.stops, ...doc.ideas].find((p) => p.id === id)?.name;
    if (d) toast(`${name} is on ${weekday(d.date)} now.`, { action: { label: 'Go there', onClick: () => onDate(d.date) } });
  };
  const toDay = (id: string, dayId: string) => {
    if (act(placeOps(doc, id, dayId)) && dayId !== day?.id) tell(id, dayId);
  };
  const letGo = (id: string, how: 'waiting' | 'dropped') => {
    if (starredBy(doc, id, me).length) return setAsking(id);
    if (how === 'dropped') return setDropping(id);
    if (act(dropOps(doc, id, 'waiting'))) setPicked(null);
  };

  const under = (x: number, y: number) => {
    for (const el of document.elementsFromPoint(x, y)) {
      const tab = el.closest<HTMLElement>('[data-day-tab]');
      if (tab) return tab.dataset.dayTab!;
      if (el.closest('[data-ideas]')) return 'ideas';
    }
    return null;
  };
  const near = (y: number) => {
    const box = scroller.current?.getBoundingClientRect();
    const [top, bottom] = wide && box ? [box.top, box.bottom] : [150, innerHeight - 90];
    edge.current = y < top + 50 ? -9 : y > bottom - 50 ? 9 : 0;
  };
  const dragOut = (d: Drag, phase: 'move' | 'drop' | 'cancel') => {
    const at = under(d.x, d.y);
    const target = at === day?.id ? null : at;
    if (phase === 'move') {
      near(d.y);
      setOver(target ?? '');
      return target !== null;
    }
    edge.current = 0;
    setOver(null);
    if (phase === 'cancel' || !target) return false;
    if (target === 'ideas') letGo(d.id, 'waiting');
    else toDay(d.id, target);
    return true;
  };

  const start = useRef<{ x: number; y: number; id: string } | null>(null);
  const grip = (idea: Idea) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      start.current = { x: e.clientX, y: e.clientY, id: idea.id };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const s = start.current;
      if (!s || !day) return;
      if (!held && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return;
      near(e.clientY);
      const strip = document.querySelector('.plan-strip .ribbon');
      const r = strip?.getBoundingClientRect();
      const inside = r && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top - 20 && e.clientY < r.bottom + 20;
      const at = under(e.clientX, e.clientY);
      const onTab = at && at !== 'ideas' ? at : null;
      setHeld({ id: idea.id, name: idea.name, x: e.clientX, y: e.clientY, day: onTab, index: inside && !onTab ? indexAt(strip!, e.clientY, day, stops, ctx, size) : null });
    },
    onPointerUp: () => {
      start.current = null;
      if (held && day) {
        if (held.day) toDay(held.id, held.day);
        else if (held.index !== null) act(moveOps(doc, held.id, day.id, held.index));
      }
      setHeld(null);
    },
    onPointerCancel: () => {
      start.current = null;
      setHeld(null);
    }
  });

  if (!day || !plan) return <NoDays />;
  const n = days.indexOf(day) + 1;
  const guestIdea = held && doc.ideas.find((i) => i.id === held.id);
  const label = weekday(day.date);

  const editor = place && (
    <PlaceEditor
      key={place.id} place={place} onClose={() => setPicked(null)} onDay={(d) => toDay(place.id, d)}
      onIdeas={() => letGo(place.id, 'waiting')} onDrop={() => letGo(place.id, 'dropped')}
    />
  );
  const adder = (
    <AddPlace
      spot={spot} setSpot={setSpot} picking={picking} dayLabel={label}
      setPicking={(on) => { setPicking(on); if (!wide) setView(on ? 'map' : 'ideas'); }}
      onAdded={(id, onDay) => {
        if (!wide) setView(onDay ? 'strip' : 'ideas');
        if (onDay) act(placeOps(trip.store.getSnapshot().doc!, id, day.id));
        else toast('Added to the ideas. Vote on it, or drag it onto a day.');
      }}
    />
  );
  const ideas = <Ideas grip={grip} dayLabel={label} onPick={setPicked} onPlace={(id) => toDay(id, day.id)} held={held?.id} />;
  const strip = (
    <Ribbon
      key={day.id} day={day} stops={stops} ctx={ctx} size={size} starred={starred} selected={picked}
      onSelect={(id) => setPicked(picked === id ? null : id)} onMove={(id, index) => { edge.current = 0; setOver(null); act(moveOps(doc, id, day.id, index)); }}
      onDragOut={dragOut}
      onMoveDay={(id, by) => {
        const next = days[n - 1 + by];
        if (!next) return void toast(`There is no day ${by < 0 ? 'before' : 'after'} this one.`);
        toDay(id, next.id);
      }}
      guest={guestIdea && held!.index !== null ? { stop: asStop(guestIdea, day.id, 0), index: held!.index } : null}
    />
  );
  const map = config.parts.map && (
    <TripMap
      plans={[plan]} ideas={doc.ideas.filter((i) => i.status === 'waiting')} selected={picked} onSelect={setPicked} picked={spot} label={`Map of ${label}`}
      onPick={picking ? (at) => { setSpot({ ...at, name: '', address: '' }); if (!wide) setView('ideas'); } : undefined}
    />
  );
  const verdict = <Verdict doc={doc} plan={plan} onOffer={(o) => act(offerOps(doc, day.id, o.change))} />;
  const waiting = doc.ideas.filter((i) => i.status === 'waiting');
  const fine = doc.trip.finePrint && <p className='fine'>{doc.trip.finePrint}</p>;

  return (
    <main className='plan' data-dragging={moving ? '' : undefined}>
      <DayTabs days={days.map((d) => plans.get(d.id)!)} current={day.id} over={held?.day ?? over} onDate={onDate} />
      {wide ? (
        <div className='plan-wide'>
          <div className='plan-map'>{map}{picking && <p className='map-hint'>Tap the spot on the map.</p>}</div>
          <div className='plan-strip' ref={scroller}>
            {strip}
            {!stops.length && <EmptyDay />}
          </div>
          <div className='plan-side' data-ideas='' data-over={over === 'ideas' ? '' : undefined}>
            {editor ?? <><div><DayHead day={day} n={n} onGo={onDate} />{verdict}{fine}</div>{adder}{ideas}</>}
          </div>
        </div>
      ) : (
        <>
          <DayHead day={day} n={n} onGo={onDate} />
          <div className='switch' role='group' aria-label='Show'>
            {(['strip', ...(config.parts.map ? ['map'] : []), 'ideas'] as const).map((v) => (
              <button key={v} type='button' aria-pressed={view === v} onClick={() => setView(v as typeof view)}>{v === 'strip' ? 'Strip' : v === 'map' ? 'Map' : `Ideas ${waiting.length}`}</button>
            ))}
          </div>
          {view === 'strip' && (
            <>
              <div className='plan-verdict'>{verdict}{fine}</div>
              <div className='plan-strip'>{strip}{!stops.length && <EmptyDay />}</div>
              {waiting.length > 0 && (
                <div className='tray' data-ideas='' data-over={over === 'ideas' ? '' : undefined}>
                  <p>Pull an idea up onto the strip</p>
                  <ul>{waiting.map((i) => (
                    <li key={i.id}><button type='button' className='tray-tag' data-held={held?.id === i.id ? '' : undefined} {...grip(i)} onClick={() => !held && setPicked(i.id)}>{starred.has(i.id) && <StarShape />}{i.name}</button></li>
                  ))}</ul>
                </div>
              )}
            </>
          )}
          {view === 'map' && <div className='plan-map'>{map}{picking && <p className='map-hint'>Tap the spot on the map.</p>}</div>}
          {view === 'ideas' && <div className='plan-ideas'>{adder}{ideas}</div>}
          {editor && <Dialog side title='Place' onClose={() => setPicked(null)}>{editor}</Dialog>}
        </>
      )}
      {held && <div className='ghost' style={{ left: held.x, top: held.y }} aria-hidden='true'>{held.name}</div>}
      {asking && <AskFirst id={asking} onClose={() => setAsking(null)} />}
      {dropping && <WhyDrop id={dropping} onClose={(done) => { setDropping(null); if (done) setPicked(null); }} />}
      {!planner && <span className='sr-only'>You are a traveler on this trip. Planners set the days.</span>}
    </main>
  );
}

function DayTabs({ days, current, over, onDate }: { days: DayPlan[]; current: string; over: string | null; onDate: (d: string) => void }) {
  const { act, planner } = useTrip();
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-current]');
    if (el && row.current) row.current.scrollLeft = el.offsetLeft - 60;
  }, [current]);
  return (
    <nav className='day-tabs' aria-label='Days' ref={row}>
      {days.map((p) => {
        const full = Math.min(1, Math.max(0, (p.endAt - p.startAt) / (p.limitAt - p.startAt)));
        return (
          <button key={p.day.id} type='button' data-day-tab={p.day.id} data-over={over === p.day.id ? '' : undefined} data-bad={p.works ? undefined : ''} aria-current={p.day.id === current ? 'true' : undefined} onClick={() => onDate(p.day.date)}>
            <b>{weekday(p.day.date).slice(0, 3)} {shortDate(p.day.date).split(' ')[1]}</b>
            <span>{p.day.title || (p.items.length ? `${p.items.length} ${p.items.length === 1 ? 'stop' : 'stops'}` : 'Empty')}</span>
            <i style={{ width: `${full * 100}%` }} />
            {!p.works && <em className='sr-only'>, too much for 1 day</em>}
          </button>
        );
      })}
      {planner && days.length < config.limits.tripDays && (
        <button type='button' className='day-add' onClick={() => {
          const date = addDays(days.at(-1)!.day.date, 1);
          if (act({ t: 'add', entity: 'day', item: { id: crypto.randomUUID(), date, title: '', note: '', notePrivate: false, startMin: config.planning.dayStart, endMin: config.planning.dayEnd } })) onDate(date);
        }}>Add a day</button>
      )}
    </nav>
  );
}

function Ideas({ grip, dayLabel, onPick, onPlace, held }: { grip: (i: Idea) => Record<string, unknown>; dayLabel: string; onPick: (id: string) => void; onPlace: (id: string) => void; held?: string }) {
  const { doc } = useTrip();
  const score = (id: string) => doc.votes.reduce((n, v) => n + (v.targetId === id ? v.value : 0), 0) + (starredBy(doc, id).length ? 100 : 0);
  const waiting = doc.ideas.filter((i) => i.status === 'waiting').sort((a, b) => score(b.id) - score(a.id));
  const dropped = doc.ideas.filter((i) => i.status === 'dropped');
  return (
    <section className='ideas' aria-labelledby='ideas-title'>
      <h2 id='ideas-title'>Ideas waiting for a day</h2>
      {!waiting.length && <p>None left. Every idea has a day, or nobody has had one yet. Add a place above.</p>}
      <ul>
        {waiting.map((i) => (
          <li key={i.id} data-held={held === i.id ? '' : undefined}>
            <button type='button' className='idea-grip' tabIndex={-1} aria-hidden='true' {...grip(i)}><Grip /></button>
            <div>
              <button type='button' className='idea-name' onClick={() => onPick(i.id)}>{i.name}</button>
              <p className='idea-note'>{i.addedBy && <b>{nameOf(doc, i.addedBy)}{i.note ? ': ' : ''}</b>}{i.note}</p>
              <Votes id={i.id} name={i.name} />
              <button type='button' className='text-btn' onClick={() => onPlace(i.id)}>Put it on {dayLabel}</button>
            </div>
          </li>
        ))}
      </ul>
      {dropped.length > 0 && (
        <details className='dropped'>
          <summary>{dropped.length} dropped {dropped.length === 1 ? 'plan' : 'plans'}</summary>
          <ul>
            {dropped.map((i) => (
              <li key={i.id}>
                <s>{i.name}</s> <Tally doc={doc} id={i.id} />
                {(i.reason || i.droppedBy) && <p>{i.droppedBy && <b>{nameOf(doc, i.droppedBy)}{i.reason ? ': ' : ' dropped it.'}</b>}{i.reason}</p>}
                <button type='button' className='text-btn' onClick={() => onPlace(i.id)}>Put it on {dayLabel}</button>{' '}
                <button type='button' className='text-btn' onClick={() => onPick(i.id)}>Open</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const Grip = () => <svg viewBox='0 0 12 34' width='12' height='34' aria-hidden='true'><path d='M3 1v32M9 1v32' stroke='var(--route)' strokeWidth='3' /></svg>;

function EmptyDay(): ReactNode {
  return <p className='empty-day'>Nothing on this day yet. Drag an idea here, or add a place. Morning is at the bottom.</p>;
}

function NoDays() {
  const { act, planner } = useTrip();
  const [date, setDate] = useState('');
  return (
    <main className='page'>
      <h1>No days yet</h1>
      <p>A trip needs at least 1 day before anything can go on it.</p>
      {planner && (
        <form className='row' onSubmit={(e) => { e.preventDefault(); if (date) act({ t: 'add', entity: 'day', item: { id: crypto.randomUUID(), date, title: '', note: '', notePrivate: false, startMin: config.planning.dayStart, endMin: config.planning.dayEnd } }); }}>
          <Field label='First day'>{(id) => <input id={id} type='date' className='input' value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <button type='submit' className='btn btn-go'>Add the day</button>
        </form>
      )}
    </main>
  );
}

function AskFirst({ id, onClose }: { id: string; onClose: () => void }) {
  const { doc, act, me } = useTrip();
  const stop = doc.stops.find((s) => s.id === id);
  if (!stop) return null;
  const who = starredBy(doc, id, me).map((t) => nameOf(doc, t)).join(' and ');
  return (
    <Dialog title={`${who} starred this`} onClose={onClose}>
      <p>{stop.name} is the 1 thing {who} will not give up. It stays on {weekday(doc.days.find((d) => d.id === stop.dayId)!.date)} unless they agree.</p>
      <div className='row'>
        <button type='button' className='btn btn-go' autoFocus onClick={() => { if (act({ t: 'askDrop', id })) onClose(); }}>Ask {who}</button>
        <button type='button' className='btn' onClick={onClose}>Leave it</button>
      </div>
    </Dialog>
  );
}

function WhyDrop({ id, onClose }: { id: string; onClose: (done: boolean) => void }) {
  const { doc, act } = useTrip();
  const [why, setWhy] = useState('');
  const stop = doc.stops.find((s) => s.id === id);
  if (!stop) return null;
  return (
    <Dialog title={`Drop ${stop.name}?`} onClose={() => onClose(false)}>
      <form className='form' onSubmit={(e) => { e.preventDefault(); onClose(act(dropOps(doc, id, 'dropped', why))); }}>
        <Field label='Why? (optional)' hint='Dropped plans are kept with the votes, so nobody has to argue it twice.'>
          {(fid, more) => <input id={fid} aria-describedby={more} className='input' value={why} maxLength={300} onChange={(e) => setWhy(e.target.value)} autoFocus />}
        </Field>
        <div className='row'><button type='submit' className='btn btn-go'>Drop it</button><button type='button' className='btn' onClick={() => onClose(false)}>Keep it</button></div>
      </form>
    </Dialog>
  );
}
