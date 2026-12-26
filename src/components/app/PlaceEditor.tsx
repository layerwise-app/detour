import { config } from '~/config';
import { useTrip } from '~/client/use-trip';
import { planOf } from '~/lib/trip/schedule';
import { clockAt, duration } from '~/lib/trip/time';
import type { Idea, Kind, Mode, Stop } from '~/lib/trip/types';
import { Check, MinutesField, Pick, TextField, TimeField } from './ui';
import { byDate, dayName, KIND_NAMES, MODE_NAMES, nameOf } from './words';
import { Votes } from './Votes';

/** Everything about 1 place, on a day or still an idea. */
export function PlaceEditor({ place, onClose, onDay, onIdeas, onDrop }: {
  place: Stop | Idea; onClose: () => void; onDay: (dayId: string) => void; onIdeas: () => void; onDrop: () => void;
}) {
  const { doc, act, me, planner } = useTrip();
  const stop = 'pos' in place ? place : null;
  const entity = stop ? 'stop' : 'idea';
  const set = (fields: Record<string, unknown>) => act({ t: 'set', entity, id: place.id, fields });
  const timed = stop && planOf(doc, stop.dayId)?.items.find((i) => i.stop.id === place.id);
  const days = byDate(doc.days);
  const rides = doc.transports;
  const own = planner || (!stop && place.addedBy === me);
  return (
    <section className='editor' aria-label={place.name}>
      <header>
        <h2>{place.name}</h2>
        <button type='button' className='text-btn' onClick={onClose}>Close</button>
      </header>
      <p className='editor-when'>
        {timed ? <>{clockAt(timed.startAt, place.tz)} to {clockAt(timed.endAt, place.tz)}{timed.wait >= 5 ? `, after about ${duration(timed.wait)} of waiting` : ''}</> : place.addedBy ? `${nameOf(doc, place.addedBy)}'s idea` : 'An idea'}
      </p>
      <Votes id={place.id} name={place.name} />
      <div className='editor-move'>
        <Pick
          label={stop ? 'Day' : 'Put it on a day'} value={stop?.dayId ?? ''} onSave={(d) => d && d !== stop?.dayId && onDay(d)}
          options={[...(stop ? [] : [['', 'Not yet'] as const]), ...days.map((d) => [d.id, dayName(d.date)] as const)]}
        />
        <div className='editor-out'>
          {stop && <button type='button' className='text-btn' onClick={onIdeas}>Back to the ideas</button>}
          {stop && <button type='button' className='text-btn' onClick={onDrop}>Drop it</button>}
        </div>
      </div>
      <div className='form'>
        <div className='row'>
          <MinutesField label='Minutes there' value={place.minutes} onSave={(minutes) => minutes !== null && set({ minutes })} />
          {stop && <TimeField label='Fixed time' value={stop.fixedAt} late onSave={(fixedAt) => set({ fixedAt })} hint={stop.fixedAt === null ? 'Leave empty if it can move' : 'Clear it to let it move'} />}
        </div>
        {timed?.leg && stop && (
          <div className='row'>
            <Pick
              label='Way there' value={stop.transportId ? `t:${stop.transportId}` : (stop.mode ?? '')}
              options={[['', 'Work it out'], ...MODE_NAMES, ...rides.map((r) => [`t:${r.id}`, `Booked: ${r.name}`] as const)]}
              onSave={(v: string) => set(v.startsWith('t:') ? { transportId: v.slice(2), mode: null, travelMinutes: null } : { transportId: null, mode: (v || null) as Mode | null })}
            />
            {!stop.transportId && <MinutesField label='Minutes to get there' max={2880} value={stop.travelMinutes} empty={`about ${timed.leg.minutes}`} hint='An estimate until you type it' onSave={(travelMinutes) => set({ travelMinutes })} />}
          </div>
        )}
        <div className='row'>
          <TimeField label='Opens' value={place.opens} onSave={(opens) => set({ opens })} />
          <TimeField label='Closes' value={place.closes} onSave={(closes) => set({ closes })} />
          <Pick label='Meal' value={place.meal ?? ''} options={[['', 'No'], ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner']]} onSave={(m) => set({ meal: m || null })} />
        </div>
        <TextField label='Note' value={place.note} long onSave={(note) => set({ note })} />
        <Check label='Only travelers see this note, not people with the reader link' checked={place.notePrivate} onChange={(notePrivate) => set({ notePrivate })} />
        <details className='rarely'>
          <summary>Name, kind, and address</summary>
          <div className='form'>
            <TextField label='Name' value={place.name} maxLength={120} check={(v) => (v ? null : 'It needs a name.')} onSave={(name) => set({ name })} />
            <Pick label='Kind' value={place.kind} options={KIND_NAMES} onSave={(kind: Kind) => set({ kind })} />
            <TextField label='Address' value={place.address} maxLength={240} onSave={(address) => set({ address })} />
            <p className='hint'>{place.lat.toFixed(5)}, {place.lng.toFixed(5)}. Clocks here follow {place.tz.replace(/_/g, ' ')}.</p>
          </div>
        </details>
        {!stop && own && (
          <p><button type='button' className='text-btn' onClick={() => act({ t: 'remove', entity: 'idea', id: place.id }) && onClose()}>Delete this idea</button></p>
        )}
        {!stop && 'reason' in place && place.status === 'dropped' && <TextField label='Why it was dropped' value={place.reason} maxLength={300} onSave={(reason) => set({ reason })} />}
      </div>
      <p className='fine'>{config.name} does not look up opening hours. Someone has to type them.</p>
    </section>
  );
}
