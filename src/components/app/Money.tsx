import { useMemo, useState } from 'react';
import { useTrip } from '~/client/use-trip';
import { isCurrency, notACurrency } from '~/lib/trip/currency';
import { ledger, money, minorDigits, parseAmount, toHome } from '~/lib/trip/money';
import { shortDate } from '~/lib/trip/time';
import type { Expense } from '~/lib/trip/types';
import { Check, Dialog, Field, Sure, TextField } from './ui';
import { byDate, nameOf } from './words';

export function Money() {
  const { doc, me, planner } = useTrip();
  const [open, setOpen] = useState<Expense | 'new' | null>(null);
  const { currency: home } = doc.trip;
  const l = useMemo(() => ledger(doc), [doc]);
  const rows = byDate(doc.expenses).reverse();
  return (
    <main className='page'>
      <h1>Money</h1>
      <p className='lead'>Who paid, who shares, and how to be even. This page counts. It never moves money.</p>
      <div className='two two-money'>
        <section>
          <div className='head-line'><h2>Paid so far</h2><button type='button' className='btn btn-go' onClick={() => setOpen('new')}>Add an expense</button></div>
          {!rows.length && <p>Nothing yet. The first coffee counts too.</p>}
          <ul className='rows bills'>
            {rows.map((e) => {
              const own = toHome(e.amount, e.currency, doc.trip.rates, home);
              return (
                <li key={e.id}>
                  <div><h3>{e.title}</h3><p className='fine'>{shortDate(e.date)}, {nameOf(doc, e.paidBy)} paid, {e.splitWith.length === doc.travelers.filter((t) => !t.left).length ? 'everyone shares' : `for ${e.splitWith.map((i) => nameOf(doc, i)).join(', ')}`}</p></div>
                  <div className='bill'><strong>{money(e.amount, e.currency)}</strong>{e.currency !== home && <span className='fine'>{own === null ? 'no rate yet' : money(own, home)}</span>}</div>
                  {(planner || e.paidBy === me) && <button type='button' className='text-btn' aria-label={`Change ${e.title}`} onClick={() => setOpen(e)}>Change</button>}
                </li>
              );
            })}
          </ul>
        </section>
        <section>
          <h2>To be even</h2>
          <p className='total'>{money(l.total, home)}<span>in total</span></p>
          {l.payments.length ? (
            <>
              <ul className='pays'>{l.payments.map((p) => <li key={p.from + p.to}><b>{nameOf(doc, p.from)}</b> gives <b>{nameOf(doc, p.to)}</b> <strong>{money(p.amount, home)}</strong></li>)}</ul>
              <p className='fine'>{l.payments.length === 1 ? '1 payment' : `${l.payments.length} payments`}, the fewest that work.</p>
            </>
          ) : <p>{l.total ? 'Everyone is even.' : 'Nobody owes anything.'}</p>}
          {l.missing.length > 0 && <p className='error'>{l.missing.join(' and ')} {l.missing.length === 1 ? 'has' : 'have'} no rate yet, so those expenses are not counted.</p>}
          {l.total > 0 && (
            <table className='balance'><caption className='sr-only'>Paid and balance for each person</caption>
              <thead><tr><th scope='col'>Who</th><th scope='col'>Paid</th><th scope='col'>Balance</th></tr></thead>
              <tbody>{doc.travelers.filter((t) => !t.left || l.balance.get(t.id)).map((t) => <tr key={t.id}><th scope='row'>{t.name}</th><td>{money(l.paid.get(t.id) ?? 0, home)}</td><td>{money(l.balance.get(t.id) ?? 0, home)}</td></tr>)}</tbody>
            </table>
          )}
          <Rates />
        </section>
      </div>
      {open && <BillForm row={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </main>
  );
}

function Rates() {
  const { doc, act, planner } = useTrip();
  const { currency: home, rates } = doc.trip;
  const used = [...new Set([...Object.keys(rates), ...doc.expenses.map((e) => e.currency)])].filter((c) => c !== home).sort();
  return (
    <div className='rates'>
      <h2>Rates</h2>
      {!used.length && <p>Everything is in {home}. A rate box appears here when someone pays in another currency.</p>}
      <div className='form'>
        {used.map((c) => (
          <TextField
            key={c} label={`1 ${c} in ${home}`} value={rates[c] ?? ''} inputMode='decimal' disabled={!planner} placeholder='Type the rate you got'
            check={(v) => (/^\d{1,9}(\.\d{1,10})?$/.test(v) && Number(v) > 0 ? null : 'Type a rate such as 0.0502.')}
            onSave={(v) => act({ t: 'set', entity: 'trip', id: doc.trip.id, fields: { rates: { ...rates, [c]: v } } })}
          />
        ))}
      </div>
      <p className='fine'>{planner ? 'Typed by you, not looked up.' : 'Planners type the rates.'}</p>
    </div>
  );
}

function BillForm({ row, onClose }: { row: Expense | null; onClose: () => void }) {
  const { doc, me, act, planner } = useTrip();
  const people = doc.travelers.filter((t) => !t.left || row?.splitWith.includes(t.id) || row?.paidBy === t.id);
  const [error, setError] = useState<{ at: 'amount' | 'currency' | 'who'; text: string } | null>(null);
  const wrong = (at: 'amount' | 'currency' | 'who') => (error?.at === at ? error.text : undefined);
  const days = doc.days.map((d) => d.date).sort();
  const today = new Date().toLocaleDateString('en-CA');
  const last = row ?? doc.expenses.at(-1);
  const save = (f: FormData) => {
    const currency = String(f.get('currency')).trim().toUpperCase();
    if (!isCurrency(currency)) return setError({ at: 'currency', text: notACurrency(currency) });
    const amount = parseAmount(String(f.get('amount')), currency);
    if (amount === null) return setError({ at: 'amount', text: `Type an amount such as ${minorDigits(currency) ? '24.50' : '2450'}.` });
    const next = { title: String(f.get('title')).trim(), amount, currency, date: String(f.get('date')), paidBy: String(f.get('paidBy') ?? me), splitWith: people.filter((p) => f.get(`with-${p.id}`)).map((p) => p.id) };
    if (!next.splitWith.length) return setError({ at: 'who', text: 'Pick at least 1 person who shares it.' });
    const same = (k: keyof typeof next) => JSON.stringify(row?.[k]) === JSON.stringify(next[k]);
    const fields = Object.fromEntries(Object.entries(next).filter(([k]) => !same(k as keyof typeof next)));
    const ok = row ? act(Object.keys(fields).length ? { t: 'set', entity: 'expense', id: row.id, fields } : []) : act({ t: 'add', entity: 'expense', item: { id: crypto.randomUUID(), ...next } });
    if (ok) onClose();
  };
  return (
    <Dialog title={row ? 'Change the expense' : 'Add an expense'} onClose={onClose}>
      <form className='form' onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }}>
        <Field label='What for'>{(id) => <input id={id} name='title' className='input' required maxLength={120} defaultValue={row?.title} autoComplete='off' autoFocus />}</Field>
        <div className='row'>
          <Field label='Amount' error={wrong('amount')}>{(id, more) => <input id={id} aria-describedby={more} aria-invalid={Boolean(more)} name='amount' className='input' inputMode='decimal' required defaultValue={row ? (row.amount / 10 ** minorDigits(row.currency)).toFixed(minorDigits(row.currency)) : ''} autoComplete='off' />}</Field>
          <Field label='Currency' error={wrong('currency')}>{(id, more) => <input id={id} aria-describedby={more} aria-invalid={Boolean(more)} name='currency' className='input' required maxLength={3} list='currencies' defaultValue={last?.currency ?? doc.trip.currency} autoCapitalize='characters' autoComplete='off' />}</Field>
          <datalist id='currencies'>{[...new Set([doc.trip.currency, ...Object.keys(doc.trip.rates), 'USD', 'EUR', 'GBP', 'MXN', 'ISK', 'JPY', 'CAD'])].map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div className='row'>
          <Field label='Paid by'>{(id) => <select id={id} name='paidBy' className='input' defaultValue={row?.paidBy ?? me} disabled={!planner}>{people.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}</Field>
          <Field label='Date'>{(id) => <input id={id} name='date' type='date' className='input' required defaultValue={row?.date ?? (days[0] && (today < days[0] || today > days.at(-1)!) ? days[0] : today)} />}</Field>
        </div>
        <fieldset className='field'><legend>Shared by</legend><div className='checks'>{people.map((p) => <Check key={p.id} name={`with-${p.id}`} label={p.name} checked={row ? row.splitWith.includes(p.id) : true} />)}</div></fieldset>
        {wrong('who') && <p className='error' role='alert'>{wrong('who')}</p>}
        <div className='row'><button type='submit' className='btn btn-go'>Save</button>{row && <Sure label='Delete' question='Delete this expense?' yes='Delete' onYes={() => { if (act({ t: 'remove', entity: 'expense', id: row.id })) onClose(); }} />}</div>
      </form>
    </Dialog>
  );
}
