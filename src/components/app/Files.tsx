import { Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { config } from '~/config';
import { download, fileName } from '~/client/download';
import { readError } from '~/client/errors';
import { vault } from '~/client/keep';
import { useTrip } from '~/client/use-trip';
import { calendarFile } from '~/lib/trip/calendar';
import { isCurrency, notACurrency } from '~/lib/trip/currency';
import { writeTripFile } from '~/lib/trip/file';
import { deleteTrip } from '~/server/functions';
import { Pick, Sure, TextField } from './ui';
import { MODE_NAMES } from './words';

const PACES = [['1', 'Normal'], ['0.85', 'Slow, with stops for photos'], ['0.7', 'With small children'], ['1.2', 'Fast']] as const;

export function Files() {
  const { doc, act, planner, local, snap } = useTrip();
  const navigate = useNavigate();
  const { trip } = doc;
  const set = (fields: Record<string, unknown>) => act({ t: 'set', entity: 'trip', id: trip.id, fields });
  const pace = String(trip.pace);
  const gone = async () => {
    try {
      if (!local) await deleteTrip({ data: { tripId: trip.id } });
      vault().remove(trip.id);
      toast(`${trip.name} is deleted.`);
      await navigate({ to: '/dashboard' });
    } catch (e) {
      toast.error(readError(e).text);
    }
  };
  return (
    <main className='page'>
      <h1>Trip and files</h1>
      <div className='two'>
        <section>
          <h2>The trip</h2>
          {planner ? (
            <div className='form'>
              <TextField label='Name' value={trip.name} maxLength={80} check={(v) => (v ? null : 'The trip needs a name.')} onSave={(name) => set({ name })} />
              <TextField label='In 2 sentences' long value={trip.summary} maxLength={600} onSave={(summary) => set({ summary })} />
              <TextField label='Small line under the trip' value={trip.finePrint ?? ''} maxLength={200} onSave={(finePrint) => set({ finePrint })} />
              <Pick label='When it is too far to walk' value={trip.mode} options={MODE_NAMES} onSave={(mode) => set({ mode })} />
              <Pick label='Walking pace' value={pace} options={PACES.some(([v]) => v === pace) ? PACES : [...PACES, [pace, `${pace} times normal`]]} onSave={(v) => set({ pace: Number(v) })} />
              <TextField label='Home currency' value={trip.currency} maxLength={3} hint={Object.keys(trip.rates).length ? 'Changing it clears the typed rates' : undefined} check={(v) => (isCurrency(v.toUpperCase()) ? null : notACurrency(v.toUpperCase()))} onSave={(v) => set({ currency: v.toUpperCase(), rates: {} })} />
            </div>
          ) : <p>Only planners change the name, pace, and currency.</p>}
        </section>
        <section>
          <h2>Take it with you</h2>
          <ul className='rows'>
            {config.parts.print && <li><h3>Print</h3><p>1 strip on each page, to fold and lose in a jacket.</p><Link to='/t/$tripId/print' params={{ tripId: trip.id }} className='btn'>Open the print version</Link></li>}
            {config.parts.calendar && <li><h3>Calendar file</h3><p>Every stop and ride at its local time.</p><button type='button' className='btn' onClick={() => download(`${fileName(trip.name)}.ics`, calendarFile(doc), 'text/calendar')}>Download .ics</button></li>}
            <li><h3>Trip file</h3><p>The whole trip as text. Anyone can import it as a new trip. It includes booking numbers and expenses, so mind who you send it to.</p><button type='button' className='btn' onClick={() => download(`${fileName(trip.name)}.json`, writeTripFile(doc), 'application/json')}>Download .json</button></li>
          </ul>
          {planner && <div className='gap'><Sure label='Delete this trip' question={local ? 'It exists only in this browser. Delete it for good?' : 'Delete it for everyone, with all photos?'} yes='Delete the trip' onYes={() => void gone()} /></div>}
          {!snap.stored && <p className='error'>This browser is not saving. Download the trip file before you close it.</p>}
        </section>
      </div>
    </main>
  );
}
