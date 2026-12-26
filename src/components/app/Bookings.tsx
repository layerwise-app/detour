import { useState } from 'react';
import { useTrip } from '~/client/use-trip';
import { zoneAt } from '~/lib/trip/edit';
import { clock, duration, isTimeZone, shortDate, toUtc, weekday } from '~/lib/trip/time';
import type { Mode, Stay, Transport } from '~/lib/trip/types';
import { Check, Dialog, Field, fromInput, Pick, Sure, toInput } from './ui';
import { byDate, MODE_NAMES } from './words';

type Open = { kind: 'stay'; row: Stay | null } | { kind: 'transport'; row: Transport | null } | null;

export function Bookings() {
  const { doc, planner } = useTrip();
  const [open, setOpen] = useState<Open>(null);
  const rides = [...doc.transports].sort((a, b) => toUtc(a.departDate, a.departMin, a.fromTz) - toUtc(b.departDate, b.departMin, b.fromTz));
  const stays = [...doc.stays].sort((a, b) => (a.checkIn < b.checkIn ? -1 : 1));
  const edit = (o: Open) => (planner ? <button type='button' className='text-btn' onClick={() => setOpen(o)}>Change</button> : null);
  return (
    <main className='page'>
      <h1>Bookings</h1>
      <p className='lead'>Times and numbers for what is already paid for. The reader link never shows addresses of stays or booking numbers.</p>
      <div className='two'>
        <section>
          <h2>Getting there</h2>
          {!rides.length && <p>No trains, flights, or ferries yet.</p>}
          <ul className='rows'>
            {rides.map((r) => {
              const min = Math.round((toUtc(r.arriveDate, r.arriveMin, r.toTz) - toUtc(r.departDate, r.departMin, r.fromTz)) / 60000);
              return (
                <li key={r.id}>
                  <p className='row-date'>{weekday(r.departDate).slice(0, 3)}, {shortDate(r.departDate)}</p>
                  <h3>{r.name}</h3>
                  <p>{clock(r.departMin)} {r.fromName}<br />{clock(r.arriveMin)} {r.toName}{r.arriveDate !== r.departDate && ` (${shortDate(r.arriveDate)})`}</p>
                  <p className='fine'>{duration(min)}{r.fromTz !== r.toTz && ', each time on the local clock'}</p>
                  {r.booking && <p>Booking <strong className='code'>{r.booking}</strong></p>}
                  {r.note && <p>{r.note}</p>}
                  {edit({ kind: 'transport', row: r })}
                </li>
              );
            })}
          </ul>
          {planner && <button type='button' className='btn' onClick={() => setOpen({ kind: 'transport', row: null })}>Add a ride</button>}
        </section>
        <section>
          <h2>Places to sleep</h2>
          {!stays.length && <p>Nobody has booked a bed yet.</p>}
          <ul className='rows'>
            {stays.map((s) => (
              <li key={s.id}>
                <p className='row-date'>{shortDate(s.checkIn)} to {shortDate(s.checkOut)}</p>
                <h3>{s.name}</h3>
                {s.address && <p>{s.address}</p>}
                <p className='fine'>{[s.checkInMin !== null && `In from ${clock(s.checkInMin)}`, s.checkOutMin !== null && `out by ${clock(s.checkOutMin)}`].filter(Boolean).join(', ')}</p>
                {s.booking && <p>Booking <strong className='code'>{s.booking}</strong></p>}
                {s.note && <p>{s.note}</p>}
                {edit({ kind: 'stay', row: s })}
              </li>
            ))}
          </ul>
          {planner && <button type='button' className='btn' onClick={() => setOpen({ kind: 'stay', row: null })}>Add a stay</button>}
        </section>
      </div>
      {!planner && <p className='fine'>Only planners can change bookings.</p>}
      {open?.kind === 'stay' && <StayForm row={open.row} onClose={() => setOpen(null)} />}
      {open?.kind === 'transport' && <RideForm row={open.row} onClose={() => setOpen(null)} />}
    </main>
  );
}

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const changed = (row: object, next: Record<string, unknown>) => Object.fromEntries(Object.entries(next).filter(([k, v]) => (row as Record<string, unknown>)[k] !== v));

/** Zones the trip already touches, plus the ones on this device. */
function useZones() {
  const { doc } = useTrip();
  const used = [...new Set([...doc.stops, ...doc.ideas, ...doc.stays].map((s) => s.tz)), Intl.DateTimeFormat().resolvedOptions().timeZone];
  return { first: used[0]!, all: [...new Set([...used, ...Intl.supportedValuesOf('timeZone')])] };
}
function Zone({ label, name, value, zones }: { label: string; name: string; value: string; zones: string[] }) {
  return (
    <Field label={label}>{(id) => (
      <select id={id} name={name} className='input' defaultValue={value}>{zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</select>
    )}</Field>
  );
}
const In = ({ label, name, value, type = 'text', need, hint }: { label: string; name: string; value?: string; type?: string; need?: boolean; hint?: string }) => (
  <Field label={label} hint={hint}>{(id, more) => <input id={id} aria-describedby={more} name={name} type={type} required={need} className='input' defaultValue={value} maxLength={type === 'text' ? 240 : undefined} autoComplete='off' />}</Field>
);

function StayForm({ row, onClose }: { row: Stay | null; onClose: () => void }) {
  const { doc, act } = useTrip();
  const zones = useZones();
  const days = byDate(doc.days);
  const [error, setError] = useState('');
  const save = (f: FormData) => {
    const next = {
      name: text(f, 'name'), address: text(f, 'address'), tz: text(f, 'tz'), checkIn: text(f, 'checkIn'), checkOut: text(f, 'checkOut'),
      checkInMin: fromInput(text(f, 'checkInMin')), checkOutMin: fromInput(text(f, 'checkOutMin')), booking: text(f, 'booking'), note: text(f, 'note'), notePrivate: f.get('notePrivate') === 'on'
    };
    if (next.checkOut <= next.checkIn) return setError('Check-out has to be after check-in.');
    const spot = doc.stops.find((s) => s.kind === 'stay' && s.name === next.name);
    const ok = row ? act(Object.keys(changed(row, next)).length ? { t: 'set', entity: 'stay', id: row.id, fields: changed(row, next) } : [])
      : act({ t: 'add', entity: 'stay', item: { id: crypto.randomUUID(), lat: spot?.lat ?? null, lng: spot?.lng ?? null, ...next, tz: spot ? zoneAt(spot.lat, spot.lng, next.tz) : next.tz } });
    if (ok) onClose();
  };
  return (
    <Dialog title={row ? row.name : 'A place to sleep'} onClose={onClose}>
      <form className='form' onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }}>
        <In label='Name' name='name' value={row?.name} need />
        <In label='Address' name='address' value={row?.address} hint='Never shown through the reader link' />
        <div className='row'><In label='Check in' name='checkIn' type='date' value={row?.checkIn ?? days[0]?.date} need /><In label='From' name='checkInMin' type='time' value={toInput(row?.checkInMin ?? null)} /></div>
        <div className='row'><In label='Check out' name='checkOut' type='date' value={row?.checkOut ?? days.at(-1)?.date} need /><In label='By' name='checkOutMin' type='time' value={toInput(row?.checkOutMin ?? null)} /></div>
        <In label='Booking number' name='booking' value={row?.booking} />
        <Zone label='Time zone' name='tz' value={row?.tz ?? zones.first} zones={zones.all} />
        <Note row={row} />
        <Buttons error={error} row={row} onGone={() => { if (act({ t: 'remove', entity: 'stay', id: row!.id })) onClose(); }} />
      </form>
    </Dialog>
  );
}

function RideForm({ row, onClose }: { row: Transport | null; onClose: () => void }) {
  const { doc, act } = useTrip();
  const zones = useZones();
  const [mode, setMode] = useState<Mode>(row?.mode ?? 'train');
  const [error, setError] = useState('');
  const date = byDate(doc.days)[0]?.date;
  const save = (f: FormData) => {
    const next = {
      mode, name: text(f, 'name'), fromName: text(f, 'fromName'), fromTz: text(f, 'fromTz'), departDate: text(f, 'departDate'), departMin: fromInput(text(f, 'departMin')) ?? 0,
      toName: text(f, 'toName'), toTz: text(f, 'toTz'), arriveDate: text(f, 'arriveDate'), arriveMin: fromInput(text(f, 'arriveMin')) ?? 0,
      booking: text(f, 'booking'), note: text(f, 'note'), notePrivate: f.get('notePrivate') === 'on'
    };
    if (!isTimeZone(next.fromTz) || !isTimeZone(next.toTz)) return setError('Pick a time zone for both ends.');
    if (toUtc(next.arriveDate, next.arriveMin, next.toTz) <= toUtc(next.departDate, next.departMin, next.fromTz)) return setError('It arrives before it leaves. Check the dates and the 2 time zones.');
    const ok = row ? act(Object.keys(changed(row, next)).length ? { t: 'set', entity: 'transport', id: row.id, fields: changed(row, next) } : [])
      : act({ t: 'add', entity: 'transport', item: { id: crypto.randomUUID(), ...next } });
    if (ok) onClose();
  };
  return (
    <Dialog title={row ? row.name : 'A booked ride'} onClose={onClose}>
      <form className='form' onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }}>
        <Pick label='By' value={mode} options={MODE_NAMES.filter(([m]) => m !== 'walk')} onSave={setMode} />
        <In label='What it is called' name='name' value={row?.name} need hint='Such as "9:10 train to Coimbra"' />
        <fieldset className='field'><legend>Leaves</legend>
          <In label='From' name='fromName' value={row?.fromName} />
          <div className='row'><In label='Date' name='departDate' type='date' value={row?.departDate ?? date} need /><In label='Local time' name='departMin' type='time' value={toInput(row?.departMin ?? null)} need /></div>
          <Zone label='Time zone there' name='fromTz' value={row?.fromTz ?? zones.first} zones={zones.all} />
        </fieldset>
        <fieldset className='field'><legend>Arrives</legend>
          <In label='To' name='toName' value={row?.toName} />
          <div className='row'><In label='Date' name='arriveDate' type='date' value={row?.arriveDate ?? date} need /><In label='Local time' name='arriveMin' type='time' value={toInput(row?.arriveMin ?? null)} need /></div>
          <Zone label='Time zone there' name='toTz' value={row?.toTz ?? zones.first} zones={zones.all} />
        </fieldset>
        <In label='Booking number' name='booking' value={row?.booking} />
        <Note row={row} />
        <p className='hint'>To put it on a strip, open the stop it takes you to and pick this ride under "Way there".</p>
        <Buttons error={error} row={row} onGone={() => { if (act({ t: 'remove', entity: 'transport', id: row!.id })) onClose(); }} />
      </form>
    </Dialog>
  );
}

const Note = ({ row }: { row: { note: string; notePrivate: boolean } | null }) => (
  <>
    <Field label='Note'>{(id) => <textarea id={id} name='note' className='input' rows={2} defaultValue={row?.note} maxLength={2000} />}</Field>
    <Check name='notePrivate' label='Only travelers see this note' checked={row?.notePrivate ?? true} />
  </>
);
const Buttons = ({ error, row, onGone }: { error: string; row: object | null; onGone: () => void }) => (
  <>
    {error && <p className='error' role='alert'>{error}</p>}
    <div className='row'><button type='submit' className='btn btn-go'>Save</button>{row && <Sure label='Delete' question='Delete this booking here?' yes='Delete' onYes={onGone} />}</div>
  </>
);
