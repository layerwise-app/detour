import type { Expense, TripDoc } from './types';

/** Counting only: who paid, who shares, and the fewest payments to be even. */
export function minorDigits(currency: string): number {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

export function money(amount: number, currency: string): string {
  const digits = minorDigits(currency);
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount / 10 ** digits);
  } catch {
    return `${(amount / 10 ** digits).toFixed(digits)} ${currency}`;
  }
}

/** "1,234.50" to minor units. Null when it is not an amount. */
export function parseAmount(text: string, currency: string): number | null {
  const t = text.replace(/[\s,]/g, '');
  const digits = minorDigits(currency);
  const m = /^(\d{1,10})(?:\.(\d+))?$/.exec(t);
  if (!m || (m[2]?.length ?? 0) > digits) return null;
  const n = Number(m[1]) * 10 ** digits + Number((m[2] ?? '').padEnd(digits, '0') || 0);
  return n > 0 ? n : null;
}

/** Minor units in the home currency, rounded half up, in whole-number math. */
export function toHome(amount: number, currency: string, rates: Record<string, string>, home: string): number | null {
  if (currency === home) return amount;
  const m = /^(\d+)(?:\.(\d+))?$/.exec(rates[currency] ?? '');
  if (!m) return null;
  const decimals = m[2]?.length ?? 0;
  const rate = BigInt(m[1]! + (m[2] ?? ''));
  if (rate === 0n) return null;
  const num = BigInt(amount) * rate * 10n ** BigInt(minorDigits(home));
  const den = 10n ** BigInt(decimals + minorDigits(currency));
  return Number((2n * num + den) / (2n * den));
}

/** Splits to the last cent. Leftover cents go around, starting at a different person each time. */
export function split(total: number, people: string[], turn = 0): Map<string, number> {
  const n = people.length;
  const base = Math.floor(total / n);
  const left = total - base * n;
  return new Map(people.map((p, i) => [p, base + ((i - (turn % n) + n) % n < left ? 1 : 0)]));
}

export type Payment = { from: string; to: string; amount: number };
export type Ledger = {
  total: number;
  /** Paid minus own share, in home minor units. Adds up to 0. */
  balance: Map<string, number>;
  paid: Map<string, number>;
  payments: Payment[];
  /** Currencies used without a rate; those expenses are left out. */
  missing: string[];
};

export function ledger(doc: Pick<TripDoc, 'trip' | 'travelers' | 'expenses'>): Ledger {
  const { currency: home, rates } = doc.trip;
  const balance = new Map(doc.travelers.map((t) => [t.id, 0]));
  const paid = new Map(balance);
  const missing = new Set<string>();
  const add = (m: Map<string, number>, id: string, n: number) => m.set(id, (m.get(id) ?? 0) + n);
  let total = 0;
  const sorted: Expense[] = [...doc.expenses].sort((a, b) => (a.date + a.id < b.date + b.id ? -1 : 1));
  let turn = 0;
  for (const e of sorted) {
    const amount = toHome(e.amount, e.currency, rates, home);
    if (amount === null) {
      missing.add(e.currency);
      continue;
    }
    total += amount;
    add(paid, e.paidBy, amount);
    add(balance, e.paidBy, amount);
    for (const [who, share] of split(amount, [...new Set(e.splitWith)].sort(), turn++)) add(balance, who, -share);
  }
  return { total, balance, paid, payments: settle(balance), missing: [...missing] };
}

/**
 * The fewest payments. People whose balances cancel out form a closed group,
 * and a group of n needs n - 1 payments, so the most groups means the fewest
 * payments. Exact up to 14 people who owe or are owed; largest-first after that.
 */
export function settle(balance: ReadonlyMap<string, number>): Payment[] {
  const open = [...balance].filter(([, n]) => n !== 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const n = open.length;
  if (!n) return [];
  const groups: [string, number][][] = [];
  if (n <= 14) {
    const full = (1 << n) - 1;
    const sum = new Float64Array(1 << n);
    const best = new Int8Array(1 << n);
    const from = new Int32Array(1 << n);
    for (let mask = 1; mask <= full; mask++) {
      const low = Math.clz32(mask & -mask) ^ 31;
      sum[mask] = sum[mask & (mask - 1)]! + open[low]![1];
      let top = -1;
      for (let i = 0; i < n; i++)
        if (mask & (1 << i) && best[mask ^ (1 << i)]! > top) {
          top = best[mask ^ (1 << i)]!;
          from[mask] = mask ^ (1 << i);
        }
      best[mask] = top + (sum[mask] === 0 ? 1 : 0);
    }
    let group: [string, number][] = [];
    for (let mask = full; mask; mask = from[mask]!) {
      if (sum[mask] === 0 && group.length) {
        groups.push(group);
        group = [];
      }
      group.push(open[Math.clz32(mask ^ from[mask]!) ^ 31]!);
    }
    groups.push(group);
  } else groups.push(open);

  return groups.flatMap((group) => {
    const rest = group.map(([id, amount]) => ({ id, amount }));
    const out: Payment[] = [];
    for (;;) {
      rest.sort((a, b) => a.amount - b.amount || (a.id < b.id ? -1 : 1));
      const debtor = rest[0]!;
      const creditor = rest.at(-1)!;
      const amount = Math.min(-debtor.amount, creditor.amount);
      if (amount <= 0) return out;
      out.push({ from: debtor.id, to: creditor.id, amount });
      debtor.amount += amount;
      creditor.amount -= amount;
    }
  });
}
