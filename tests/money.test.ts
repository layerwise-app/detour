import { describe, expect, it } from 'vitest';
import { isCurrency } from '~/lib/trip/currency';
import { applyOp } from '~/lib/trip/ops';
import { ledger, money, parseAmount, settle, split, toHome } from '~/lib/trip/money';
import type { Expense } from '~/lib/trip/types';
import { person, trip } from './helpers';

const e = (id: string, amount: number, currency: string, paidBy: string, splitWith: string[]): Expense => ({ id, title: id, amount, currency, date: '2026-05-12', paidBy, splitWith });
const all = ['ana', 'ben', 'cleo'];

describe('money', () => {
  it('counts 3 currencies to the last cent', () => {
    const doc = trip('t', { expenses: [e('1', 10000, 'EUR', 'ana', all), e('2', 5001, 'ISK', 'ben', all), e('3', 777, 'USD', 'cleo', ['ana', 'ben'])] });
    doc.trip.rates = { EUR: '1.0873', ISK: '0.00719' };
    const l = ledger(doc);
    // 108.73 + 35.96 (5,001 krónur have no cents) + 7.77
    expect(l.total).toBe(10873 + 3596 + 777);
    expect([...l.balance.values()].reduce((a, b) => a + b, 0)).toBe(0);
    const after = new Map(l.balance);
    for (const p of l.payments) {
      after.set(p.from, after.get(p.from)! + p.amount);
      after.set(p.to, after.get(p.to)! - p.amount);
    }
    expect([...after.values()]).toEqual([0, 0, 0]);
    expect(l.payments.length).toBeLessThanOrEqual(2);
  });
  it('stays exact over many odd splits', () => {
    const people = Array.from({ length: 7 }, (_, i) => person(`p${i}`));
    const ids = people.map((p) => p.id);
    const doc = trip('t', { travelers: people, expenses: Array.from({ length: 200 }, (_, i) => e(`x${i}`, 1 + ((i * 7919) % 99991), ['USD', 'EUR', 'JPY'][i % 3]!, ids[i % 7]!, ids.slice(0, 1 + (i % 7)))) });
    doc.trip.rates = { EUR: '1.08731', JPY: '0.006412' };
    const l = ledger(doc);
    expect([...l.balance.values()].reduce((a, b) => a + b, 0)).toBe(0);
    expect(l.payments.length).toBeLessThan(7);
  });
  it('splits leftover cents fairly, starting at a different person each time', () => {
    expect([...split(100, all).values()]).toEqual([34, 33, 33]);
    expect([...split(100, all, 1).values()]).toEqual([33, 34, 33]);
  });
  it('finds the fewest payments, not just few', () => {
    // 2 closed pairs hide in here: 3 payments would also be even, 2 are enough.
    expect(settle(new Map([['a', 50], ['b', -30], ['c', 30], ['d', -50]]))).toHaveLength(2);
    expect(settle(new Map([['a', 70], ['b', -40], ['c', -30], ['d', 25], ['e', -25]]))).toHaveLength(3);
    expect(settle(new Map([['a', 0]]))).toEqual([]);
  });
  it('leaves out currencies without a rate and says which', () => {
    const l = ledger(trip('t', { expenses: [e('1', 100, 'EUR', 'ana', all), e('2', 300, 'USD', 'ana', all)] }));
    expect(l).toMatchObject({ total: 300, missing: ['EUR'] });
  });
  it('reads amounts the way each currency works', () => {
    expect(parseAmount('1,234.5', 'USD')).toBe(123450);
    expect(parseAmount('2450', 'JPY')).toBe(2450);
    for (const bad of ['24.505', '0', '-3', 'ten', '1e5']) expect(parseAmount(bad, 'USD')).toBeNull();
    expect(parseAmount('24.5', 'JPY')).toBeNull();
    expect(toHome(1, 'EUR', { EUR: '0.5' }, 'USD')).toBe(1);
    expect(money(123450, 'USD')).toBe('$1,234.50');
  });
});

describe('currencies', () => {
  it('are real ones', () => {
    for (const code of ['USD', 'EUR', 'MXN', 'ISK', 'JPY', 'KWD']) expect(isCurrency(code)).toBe(true);
    for (const code of ['SEC', 'ABC', 'XXX', 'XAU', 'DEM', 'eur', '', 'EURO']) expect(isCurrency(code)).toBe(false);
  });
  it('are checked with every edit, whoever sends it', () => {
    const who = { id: 'ana', role: 'planner' as const };
    const item = { id: 'e1', title: 'Boat', amount: 1000, currency: 'SEC', date: '2026-05-04', paidBy: 'ana', splitWith: ['ana'] };
    const add = (currency: string) => () => applyOp(trip(), { t: 'add', entity: 'expense', item: { ...item, currency } }, who);
    expect(add('SEC')).toThrow('"SEC" is not a currency');
    expect(add('EUR')).not.toThrow();
    const set = (fields: Record<string, unknown>) => () => applyOp(trip(), { t: 'set', entity: 'trip', id: 'trip-1', fields }, who);
    expect(set({ currency: 'SEC' })).toThrow();
    expect(set({ rates: { SEC: '1.2' } })).toThrow();
  });
});
