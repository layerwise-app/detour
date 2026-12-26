import { useState } from 'react';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { carryOver } from '~/client/account';
import { keepLocal } from '~/client/keep';
import { Field, Pick } from '~/components/app/ui';
import { MODE_NAMES } from '~/components/app/words';
import { Sheet } from '~/components/site/Sheet';
import { SHEET } from '~/components/site/sheet-photos';
import { config } from '~/config';
import { useSession } from '~/lib/auth-client';
import { isCurrency, notACurrency } from '~/lib/trip/currency';
import { readTripFile, TripFileError } from '~/lib/trip/file';
import { cleanLine } from '~/lib/trip/clean';
import { addDays, daysBetween, isDate } from '~/lib/trip/time';
import { emptyDoc, type Mode, type TripDoc } from '~/lib/trip/types';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/new')({
  head: () => seo({ title: `Plan a trip, on ${config.name}`, description: 'Name it, pick the days, and start throwing in places. No account needed.', path: '/new' }),
  component: NewTrip
});

const id = () => crypto.randomUUID();

function NewTrip() {
  const navigate = useNavigate();
  const { data: session } = useSession();
  const [error, setError] = useState('');
  const [moneyError, setMoneyError] = useState('');
  const [fileError, setFileError] = useState('');
  const [mode, setMode] = useState<Mode>('transit');
  const [from, setFrom] = useState(() => addDays(new Date().toLocaleDateString('en-CA'), 30));
  const [to, setTo] = useState(() => addDays(from, 3));
  // Moving the first day moves the last one with it, so the trip keeps its length.
  const moveFrom = (date: string) => {
    if (isDate(date) && isDate(from) && isDate(to)) setTo(addDays(date, Math.max(0, daysBetween(from, to))));
    if (isDate(date)) setFrom(date);
  };
  const start = async (doc: TripDoc, me: string) => {
    if (!keepLocal(doc, me)) return 'This browser will not store the trip. Turn off private browsing, or free some space, and try again.';
    // Signed in already: the trip goes straight to the account. If that fails it stays here and moves later.
    if (session) await carryOver().then(({ failed }) => failed.length && toast.error('The trip is in this browser for now. It moves to your account the next time you sign in.'));
    await navigate({ to: '/t/$tripId', params: { tripId: doc.trip.id } });
    return '';
  };
  const make = async (f: FormData) => {
    const text = (k: string) => String(f.get(k) ?? '').trim();
    const [from, to] = [text('from'), text('to')];
    const count = daysBetween(from, to) + 1;
    if (count < 1) return setError('The last day is before the first.');
    if (count > config.limits.tripDays) return setError(`A trip holds ${config.limits.tripDays} days.`);
    const others = text('others').split(/[,\n]/).map((n) => cleanLine(n, 60)).filter(Boolean);
    if (others.length + 1 > config.limits.travelers) return setError(`A trip holds ${config.limits.travelers} people.`);
    const currency = text('currency').toUpperCase();
    if (!isCurrency(currency)) return setMoneyError(notACurrency(currency));
    const doc = emptyDoc({ id: id(), name: cleanLine(text('name'), 80), summary: '', currency, rates: {}, mode, pace: 1 });
    const me = id();
    doc.travelers = [{ id: me, name: cleanLine(text('me'), 60) || 'Me', role: 'planner', joined: false, left: false, about: '' },
      ...others.map((name) => ({ id: id(), name, role: 'traveler' as const, joined: false, left: false, about: '' }))];
    doc.days = Array.from({ length: count }, (_, i) => ({ id: id(), date: addDays(from, i), title: '', note: '', notePrivate: false, startMin: config.planning.dayStart, endMin: config.planning.dayEnd }));
    setError(await start(doc, me));
  };
  const open = async (file: File) => {
    setFileError('');
    try {
      if (file.size > config.limits.tripFileBytes) throw new TripFileError('That file is too large to be a trip.');
      const doc = readTripFile(await file.text(), id);
      setFileError(await start(doc, (doc.travelers.find((t) => t.role === 'planner') ?? doc.travelers[0])!.id));
    } catch (e) {
      setFileError(e instanceof TripFileError ? e.message : 'That file could not be read.');
    }
  };

  return (
    <Sheet title='Plan a trip' photo={SHEET.start}>
      <p>{session ? 'It is saved in your account.' : 'No account needed. It stays in this browser until you want to share it.'}</p>
      <form className='form' onSubmit={(e) => { e.preventDefault(); void make(new FormData(e.currentTarget)); }}>
        <Field label='What do you call it?'>{(fid) => <input id={fid} name='name' className='input' required maxLength={80} placeholder='Lisbon before the wedding' autoComplete='off' />}</Field>
        <div className='row'>
          <Field label='First day'>{(fid) => <input id={fid} name='from' type='date' className='input' required value={from} onChange={(e) => moveFrom(e.target.value)} />}</Field>
          <Field label='Last day'>{(fid) => <input id={fid} name='to' type='date' className='input' required min={from} value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
        </div>
        <Field label='Your name'>{(fid) => <input id={fid} name='me' className='input' key={session?.user.name} defaultValue={session?.user.name} required maxLength={60} autoComplete='given-name' />}</Field>
        <Field label='Who else is coming? (optional)' hint='Names, with commas. You can invite them later.'>{(fid, more) => <input id={fid} aria-describedby={more} name='others' className='input' placeholder='Ana, Theo, Sam' autoComplete='off' />}</Field>
        <div className='row'>
          <Pick label='When it is too far to walk' value={mode} options={MODE_NAMES.filter(([m]) => m !== 'walk' && m !== 'flight' && m !== 'ferry')} onSave={setMode} />
          <Field label='Home currency' error={moneyError}>{(fid, more) => <input id={fid} aria-describedby={more} aria-invalid={Boolean(more)} onChange={() => setMoneyError('')} name='currency' className='input' defaultValue='USD' maxLength={3} required autoCapitalize='characters' autoComplete='off' />}</Field>
        </div>
        {error && <p className='error' role='alert'>{error}</p>}
        <button type='submit' className='btn btn-go'>Start planning</button>
      </form>
      <div className='after'>
        <label className='text-btn file'>Or open a trip file<input type='file' accept='.json,application/json' className='sr-only' onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void open(f); }} /></label>
        {fileError && <p className='error' role='alert'>{fileError}</p>}
      </div>
    </Sheet>
  );
}
