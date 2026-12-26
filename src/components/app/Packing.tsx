import { useState } from 'react';
import { useTrip } from '~/client/use-trip';
import type { Packing as Item } from '~/lib/trip/types';
import { nameOf } from './words';

export function Packing() {
  const { doc, act, me } = useTrip();
  const [text, setText] = useState('');
  const [who, setWho] = useState('');
  const people = doc.travelers.filter((t) => !t.left);
  const groups: [string | null, Item[]][] = [
    [null, doc.packing.filter((p) => p.travelerId === null)],
    ...[...people].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((t): [string, Item[]] => [t.id, doc.packing.filter((p) => p.travelerId === t.id)])
  ];
  const done = doc.packing.filter((p) => p.done).length;
  return (
    <main className='page'>
      <h1>Packing</h1>
      <p className='lead'>{doc.packing.length ? `${done} of ${doc.packing.length} packed.` : 'Nothing on the list yet.'} 1 person brings each shared thing, so you do not end up with 4 chargers and no soap.</p>
      <form className='row pack-add' onSubmit={(e) => { e.preventDefault(); if (text.trim() && act({ t: 'add', entity: 'packing', item: { id: crypto.randomUUID(), text: text.trim(), travelerId: who || null, done: false } })) setText(''); }}>
        <div className='field grow'><label htmlFor='pack-what'>What</label><input id='pack-what' className='input' value={text} maxLength={160} onChange={(e) => setText(e.target.value)} autoComplete='off' /></div>
        <div className='field'><label htmlFor='pack-who'>Who brings it</label>
          <select id='pack-who' className='input' value={who} onChange={(e) => setWho(e.target.value)}><option value=''>Nobody yet</option>{people.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        </div>
        <button type='submit' className='btn btn-go' disabled={!text.trim()}>Add</button>
      </form>
      <div className='pack'>
        {groups.filter(([, items]) => items.length).map(([id, items]) => (
          <section key={id ?? 'none'}>
            <h2>{id === null ? 'Nobody yet' : id === me ? `${nameOf(doc, id)} (you)` : nameOf(doc, id)}</h2>
            <ul>
              {items.map((p) => (
                <li key={p.id} data-done={p.done ? '' : undefined}>
                  <label className='check'><input type='checkbox' checked={p.done} onChange={(e) => act({ t: 'set', entity: 'packing', id: p.id, fields: { done: e.target.checked } })} /><span>{p.text}</span></label>
                  <select aria-label={`Who brings ${p.text}`} value={p.travelerId ?? ''} onChange={(e) => act({ t: 'set', entity: 'packing', id: p.id, fields: { travelerId: e.target.value || null } })}>
                    <option value=''>Nobody yet</option>{people.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  <button type='button' className='text-btn' aria-label={`Delete ${p.text}`} onClick={() => act({ t: 'remove', entity: 'packing', id: p.id })}>Delete</button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
