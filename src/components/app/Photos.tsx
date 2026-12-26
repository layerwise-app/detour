import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { readError } from '~/client/errors';
import { shrink } from '~/client/shrink';
import { useTrip } from '~/client/use-trip';
import { PhotoPage } from '~/components/trip/PhotoPage';
import { uploadPhoto } from '~/server/functions';
import { stopsOf } from '~/lib/trip/schedule';
import { Dialog, Field, Sure, TextField } from './ui';
import { byDate, dayName, nameOf } from './words';

export function Photos() {
  const { doc, local, store, snap, planner, me, act } = useTrip();
  const [file, setFile] = useState<File | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const photo = doc.photos.find((p) => p.id === open);
  return (
    <main className='page page-photos'>
      <h1>Photos</h1>
      <p className='lead'>After the trip, the reader link opens this page instead of the plan.</p>
      {local ? <p>Photos are kept in your account, not in this browser. <Link to='/sign-up' className='text-btn'>Make an account</Link> and this trip moves over with you.</p>
        : !snap.online ? <p>You are offline. Photos can be added when the connection is back.</p> : (
          <label className='btn btn-go file'>Add a photo<input type='file' accept='image/jpeg,image/png,image/webp' className='sr-only' onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ''; }} /></label>
        )}
      <PhotoPage doc={doc} onOpen={setOpen} bare />
      {!doc.photos.length && <p>No photos yet.</p>}
      {file && <Upload file={file} onClose={() => setFile(null)} onDone={() => { setFile(null); void store.sync(); toast('Photo added.'); }} />}
      {photo && (
        <Dialog title='Photo' onClose={() => setOpen(null)}>
          {planner || photo.addedBy === me ? (
            <div className='form'>
              <TextField label='Caption' value={photo.caption} maxLength={300} onSave={(caption) => act({ t: 'set', entity: 'photo', id: photo.id, fields: { caption } })} />
              <TextField label='What it shows, for people who cannot see it' value={photo.alt} maxLength={300} onSave={(alt) => act({ t: 'set', entity: 'photo', id: photo.id, fields: { alt } })} />
              <Sure label='Delete the photo' question='Delete it for everyone?' yes='Delete' onYes={() => { if (act({ t: 'remove', entity: 'photo', id: photo.id })) setOpen(null); }} />
            </div>
          ) : <p>{nameOf(doc, photo.addedBy)} added this one, so {nameOf(doc, photo.addedBy)} or a planner can change it.</p>}
        </Dialog>
      )}
    </main>
  );
}

function Upload({ file, onClose, onDone }: { file: File; onClose: () => void; onDone: () => void }) {
  const { doc } = useTrip();
  const [url] = useState(() => URL.createObjectURL(file));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (f: FormData) => {
    setBusy(true);
    setError('');
    try {
      const small = await shrink(file);
      const [kind, id] = String(f.get('where')).split(':');
      const form = new FormData();
      form.set('file', new File([small.blob], 'photo', { type: small.blob.type }));
      form.set('tripId', doc.trip.id);
      form.set('width', String(small.width));
      form.set('height', String(small.height));
      form.set('caption', String(f.get('caption')));
      form.set('alt', String(f.get('alt')));
      if (kind === 'stop') { form.set('targetId', id!); form.set('dayId', doc.stops.find((s) => s.id === id)?.dayId ?? ''); }
      if (kind === 'day') form.set('dayId', id!);
      await uploadPhoto({ data: form });
      onDone();
    } catch (e) {
      const { code, text } = readError(e);
      setError(code === 'unknown' && e instanceof Error && e.message.length < 80 ? e.message : text);
      setBusy(false);
    }
  };
  return (
    <Dialog title='Add a photo' onClose={onClose}>
      <form className='form' onSubmit={(e) => { e.preventDefault(); void send(new FormData(e.currentTarget)); }}>
        <img src={url} alt='' className='upload-look' onLoad={() => URL.revokeObjectURL(url)} />
        <Field label='Where was it?'>{(id) => (
          <select id={id} name='where' className='input'>
            <option value=''>Somewhere on the trip</option>
            {byDate(doc.days).map((d) => <optgroup key={d.id} label={dayName(d.date)}><option value={`day:${d.id}`}>{d.title || dayName(d.date)}</option>{stopsOf(doc, d.id).map((s) => <option key={s.id} value={`stop:${s.id}`}>{s.name}</option>)}</optgroup>)}
          </select>
        )}</Field>
        <Field label='Caption'>{(id) => <input id={id} name='caption' className='input' maxLength={300} />}</Field>
        <Field label='What it shows, for people who cannot see it'>{(id) => <input id={id} name='alt' className='input' required maxLength={300} />}</Field>
        {error && <p className='error' role='alert'>{error}</p>}
        <button type='submit' className='btn btn-go' disabled={busy}>{busy ? 'Resizing and sending…' : 'Add it'}</button>
        <p className='hint'>It is made smaller here first, and the location hidden in the file is removed.</p>
      </form>
    </Dialog>
  );
}
