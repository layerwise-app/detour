import { useState } from 'react';
import { toast } from 'sonner';
import { useTrip } from '~/client/use-trip';
import { copyDayOps, tidyOps } from '~/lib/trip/edit';
import { stopsOf } from '~/lib/trip/schedule';
import { addDays, isDate, weekday } from '~/lib/trip/time';
import type { Day } from '~/lib/trip/types';
import { Check, Dialog, Field, Pick, Sure, TextField, TimeField } from './ui';
import { byDate, dayName } from './words';

export function DayHead({ day, n, onGo }: { day: Day; n: number; onGo: (date: string) => void }) {
  const { doc, act, planner } = useTrip();
  const [open, setOpen] = useState(false);
  const count = stopsOf(doc, day.id).length;
  const tidy = () => {
    const ops = tidyOps(doc, day.id);
    if (!ops.length) return void toast('This is already the shortest sensible order.');
    if (act(ops)) toast('In order. Fixed times stayed put.', { action: { label: 'Undo', onClick: () => act(stopsOf(doc, day.id).map((s) => ({ t: 'set' as const, entity: 'stop' as const, id: s.id, fields: { pos: s.pos, ...(s.transportId ? {} : { mode: s.mode, travelMinutes: s.travelMinutes }) } }))) } });
  };
  return (
    <header className='day-head'>
      <div>
        <p className='spread-date'>Day {n}, {dayName(day.date)}</p>
        <h1>{day.title || weekday(day.date)}</h1>
        {day.note && <p className='day-note'>{day.note}</p>}
      </div>
      <div className='day-actions'>
        <button type='button' className='btn' disabled={count < 2} onClick={tidy}>Put this day in order</button>
        {planner && <button type='button' className='text-btn' onClick={() => setOpen(true)}>Change the day</button>}
      </div>
      {open && <DaySheet day={day} onClose={() => setOpen(false)} onGo={onGo} />}
    </header>
  );
}

function DaySheet({ day, onClose, onGo }: { day: Day; onClose: () => void; onGo: (date: string) => void }) {
  const { doc, act } = useTrip();
  const days = byDate(doc.days);
  const others = days.filter((d) => d.id !== day.id);
  const [to, setTo] = useState(addDays(days.at(-1)!.date, 1));
  const [other, setOther] = useState(others[0]?.id ?? '');
  const set = (fields: Record<string, unknown>) => act({ t: 'set', entity: 'day', id: day.id, fields });
  return (
    <Dialog title={dayName(day.date)} onClose={onClose}>
      <div className='form'>
        <TextField label='Name of the day' value={day.title} maxLength={100} onSave={(title) => set({ title })} />
        <TextField label='Note' long value={day.note} onSave={(note) => set({ note })} />
        <Check label='Only travelers see this note' checked={day.notePrivate} onChange={(notePrivate) => set({ notePrivate })} />
        <div className='row'>
          <TimeField label='Start' need value={day.startMin} onSave={(v) => v !== null && set({ startMin: v })} />
          <TimeField label='Call it a day' need late value={day.endMin} onSave={(v) => v !== null && set({ endMin: v })} />
        </div>
        <hr />
        <div className='row'>
          <Field label='Copy this day to'>{(id) => <input id={id} type='date' className='input' value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
          <button type='button' className='btn' disabled={!isDate(to)} onClick={() => { if (act(copyDayOps(doc, day.id, to, () => crypto.randomUUID()))) { onClose(); onGo(to); } }}>Copy</button>
        </div>
        {others.length > 0 && (
          <div className='row'>
            <Pick label='Swap with' value={other} options={others.map((d) => [d.id, `${dayName(d.date)}${d.title ? `: ${d.title}` : ''}`])} onSave={setOther} />
            <button type='button' className='btn' onClick={() => { const date = days.find((d) => d.id === other)?.date; if (date && act({ t: 'swap', a: day.id, b: other })) { onClose(); onGo(date); toast('Swapped. Booked rides keep their own dates, so check those.'); } }}>Swap</button>
          </div>
        )}
        <hr />
        {days.length > 1 && <Sure label='Remove this day' question='Its places go back to the ideas.' yes='Remove the day' onYes={() => { const next = others[0]!; if (act({ t: 'remove', entity: 'day', id: day.id })) { onClose(); onGo(next.date); } }} />}
      </div>
    </Dialog>
  );
}
