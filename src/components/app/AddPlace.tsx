import { useState, type FormEvent } from 'react';
import { config } from '~/config';
import { useTrip } from '~/client/use-trip';
import { readError } from '~/client/errors';
import { newIdea } from '~/lib/trip/edit';
import { readMapLink } from '~/lib/trip/links';
import type { Kind } from '~/lib/trip/types';
import { findPlaces } from '~/server/functions';
import type { FoundPlace } from '~/db/schema';
import { Field, Pick } from './ui';
import { KIND_NAMES } from './words';

export type Spot = { lat: number; lng: number; name: string; address: string };

/** 3 ways in: search, paste a link or coordinates, or tap the map. */
export function AddPlace({ spot, setSpot, picking, setPicking, onAdded, dayLabel }: {
  spot: Spot | null; setSpot: (s: Spot | null) => void; picking: boolean; setPicking: (on: boolean) => void;
  onAdded: (id: string, onDay: boolean) => void; dayLabel: string | null;
}) {
  const { act } = useTrip();
  const [text, setText] = useState('');
  const [found, setFound] = useState<FoundPlace[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { parts, map } = config;

  const look = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setFound(null);
    if (!text.trim()) return setError('Type a name, or paste a map link or coordinates.');
    const link = readMapLink(text);
    if ('point' in link) return setSpot({ ...link.point, name: link.name, address: '' });
    if (/^(https?:|geo:)|°|^-?\d+(\.\d+)?\s*,/i.test(text.trim()) || !parts.placeSearch) return setError(link.error);
    setBusy(true);
    try {
      setFound(await findPlaces({ data: { query: text } }));
    } catch (e) {
      const { code, text: words } = readError(e);
      setError(code === 'offline' ? 'Search needs a connection. Pasted coordinates work without one.' : words);
    } finally {
      setBusy(false);
    }
  };
  const save = (form: FormData, onDay: boolean) => {
    if (!spot) return;
    const name = String(form.get('name') ?? '').trim();
    if (!name) return setError('Give it a name.');
    const idea = newIdea({ ...spot, id: crypto.randomUUID(), name, kind: String(form.get('kind')) as Kind });
    if (!act({ t: 'add', entity: 'idea', item: idea })) return;
    setSpot(null);
    setFound(null);
    setText('');
    setPicking(false);
    setError('');
    onAdded(idea.id, onDay);
  };

  if (spot)
    return (
      <form key={`${spot.lat},${spot.lng}`} className='form add' onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget), (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'day'); }}>
        <Field label='What is it called?' error={error} hint={`${spot.address || `${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}`}`}>
          {(id, more) => <input id={id} aria-describedby={more} name='name' className='input' defaultValue={spot.name} autoFocus maxLength={120} autoComplete='off' />}
        </Field>
        <KindPick />
        <div className='row'>
          <button type='submit' value='idea' className='btn btn-go'>Add to the ideas</button>
          {dayLabel && <button type='submit' value='day' className='btn'>Put it on {dayLabel}</button>}
          <button type='button' className='text-btn' onClick={() => { setSpot(null); setError(''); }}>Cancel</button>
        </div>
      </form>
    );
  return (
    <form className='add' onSubmit={look} role='search'>
      <Field label='Add a place' error={error} hint={parts.placeSearch ? 'A name and city, a map link, or coordinates' : 'A map link or coordinates'}>
        {(id, more) => (
          <span className='add-line'>
            <input id={id} aria-describedby={more} className='input' value={text} onChange={(e) => { setText(e.target.value); setError(''); }} placeholder='Miradouro da Graça, Lisbon' autoComplete='off' maxLength={2000} />
            <button type='submit' className='btn' disabled={busy}>{busy ? 'Looking…' : parts.placeSearch ? 'Search' : 'Find it'}</button>
          </span>
        )}
      </Field>
      {parts.map && (
        <button type='button' className='text-btn' aria-pressed={picking} onClick={() => setPicking(!picking)}>{picking ? 'Tap the map now, or cancel' : 'Or tap the map'}</button>
      )}
      {found && (
        <div className='found' role='status'>
          {found.length ? (
            <ul>{found.map((f) => (
              <li key={`${f.lat},${f.lng}`}><button type='button' onClick={() => setSpot(f)}><strong>{f.name}</strong><span>{f.address}</span></button></li>
            ))}</ul>
          ) : <p>Nothing by that name. Add the city, or tap the map.</p>}
          <p className='fine'>{config.places.credit}. <a href={map.credit.match(/https:\/\/www\.openstreetmap[^"]*/)?.[0]} target='_blank' rel='noopener noreferrer'>License</a></p>
        </div>
      )}
    </form>
  );
}

function KindPick() {
  const [kind, setKind] = useState<Kind>('sight');
  return (
    <>
      <Pick label='What kind of place?' value={kind} options={KIND_NAMES} onSave={setKind} />
      <input type='hidden' name='kind' value={kind} />
    </>
  );
}
