/**
 * Clock times belong to places. Everything here goes through real instants
 * (UTC milliseconds), so borders, midnight, and clock changes come out right.
 */
const formatters = new Map<string, Intl.DateTimeFormat>();

function parts(tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric'
    });
    formatters.set(tz, f);
  }
  return f;
}

export function isTimeZone(tz: string): boolean {
  try {
    parts(tz);
    return true;
  } catch {
    return false;
  }
}

const QUARTER = 900000;
const offsets = new Map<string, Map<number, number>>();

/** Minutes the zone is ahead of UTC at this instant. Clocks only change on a quarter hour, so 1 answer serves the whole quarter. */
export function offsetAt(utc: number, tz: string): number {
  let known = offsets.get(tz);
  if (!known) offsets.set(tz, (known = new Map()));
  const quarter = Math.floor(utc / QUARTER);
  let offset = known.get(quarter);
  if (offset === undefined) {
    offset = readOffset(quarter * QUARTER, tz);
    if (known.size > 5000) known.clear();
    known.set(quarter, offset);
  }
  return offset;
}

function readOffset(utc: number, tz: string): number {
  const p: Record<string, number> = {};
  for (const part of parts(tz).formatToParts(utc)) p[part.type] = Number(part.value);
  const local = Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((local - Math.floor(utc / 1000) * 1000) / 60000);
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDate(value: string): boolean {
  const m = DATE.exec(value);
  if (!m) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/**
 * The instant a wall clock in `tz` shows `minutes` past midnight on `date`.
 * Minutes may run past 1440 into the next day. A time skipped by a clock
 * change moves forward by the skipped hour; a repeated one means the first.
 */
export function toUtc(date: string, minutes: number, tz: string): number {
  const wall = Date.parse(`${date}T00:00:00Z`) + minutes * 60000;
  const before = offsetAt(wall - 86400000, tz);
  const after = offsetAt(wall + 86400000, tz);
  for (const off of before === after ? [before] : [before, after]) {
    const utc = wall - off * 60000;
    if (offsetAt(utc, tz) === off) return utc;
  }
  const guess = wall - before * 60000;
  if (offsetAt(guess, tz) === before) return guess;
  // In the gap: read the clock as if it had not jumped yet.
  return guess;
}

export function localDate(utc: number, tz: string): string {
  return new Date(utc + offsetAt(utc, tz) * 60000).toISOString().slice(0, 10);
}

export function localMinutes(utc: number, tz: string): number {
  const d = new Date(utc + offsetAt(utc, tz) * 60000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function clock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function clockAt(utc: number, tz: string): string {
  return clock(localMinutes(utc, tz));
}

/** "2 h 5 min" */
export function duration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  return h ? (m % 60 ? `${h} h ${m % 60} min` : `${h} h`) : `${m} min`;
}

/** Reads "9:40 AM", "9am", "14:05", or "9". Null when it is not a time. */
export function parseClock(text: string): number | null {
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?m?\.?\s*$/i.exec(text);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (min > 59 || h > 24) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  }
  return h * 60 + min > 1440 ? null : h * 60 + min;
}

const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options });
const LONG = dateFormat({ month: 'long', day: 'numeric', year: 'numeric' });
const SHORT = dateFormat({ month: 'short', day: 'numeric' });
const WEEKDAY = dateFormat({ weekday: 'long' });
const at = (date: string) => new Date(`${date}T00:00:00Z`);

export const longDate = (date: string) => LONG.format(at(date));
export const shortDate = (date: string) => SHORT.format(at(date));
export const weekday = (date: string) => WEEKDAY.format(at(date));

export function dateRange(from: string, to: string): string {
  if (from === to) return longDate(from);
  const [a, b] = [at(from), at(to)];
  if (from.slice(0, 7) === to.slice(0, 7))
    return `${dateFormat({ month: 'long', day: 'numeric' }).format(a)} to ${b.getUTCDate()}, ${b.getUTCFullYear()}`;
  return from.slice(0, 4) === to.slice(0, 4)
    ? `${dateFormat({ month: 'long', day: 'numeric' }).format(a)} to ${longDate(to)}`
    : `${longDate(from)} to ${longDate(to)}`;
}
