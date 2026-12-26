import { planOf } from './schedule';
import { config } from '~/config';
import type { TripDoc } from './types';

const stamp = (utc: number) => new Date(utc).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lines of at most 75 bytes, continued with a space, as the format asks. */
function fold(line: string): string {
  const out: string[] = [];
  let part = '';
  let size = 0;
  for (const ch of line) {
    const bytes = new TextEncoder().encode(ch).length;
    if (size + bytes > (out.length ? 74 : 75)) {
      out.push(part);
      part = '';
      size = 0;
    }
    part += ch;
    size += bytes;
  }
  return [...out, part].join('\r\n ');
}

/** An .ics file. Times are instants in UTC, so every phone shows them in the right zone. */
export function calendarFile(doc: TripDoc, now = Date.now()): string {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${config.name}//Trip//EN`, 'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escape(doc.trip.name)}`
  ];
  const event = (uid: string, start: number, end: number, title: string, where: string, about: string) =>
    lines.push(
      'BEGIN:VEVENT', `UID:${uid}@detour`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(Math.max(end, start + 60000))}`, `SUMMARY:${escape(title)}`,
      ...(where ? [`LOCATION:${escape(where)}`] : []),
      ...(about ? [`DESCRIPTION:${escape(about)}`] : []), 'END:VEVENT'
    );
  for (const day of [...doc.days].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    for (const item of planOf(doc, day.id)?.items ?? []) {
      const ride = item.leg?.transport;
      if (ride && item.leg)
        event(ride.id, item.leg.leaveAt, item.leg.arriveAt, ride.name, ride.fromName, [ride.toName && `To ${ride.toName}`, ride.booking && `Booking ${ride.booking}`].filter(Boolean).join('\n'));
      const s = item.stop;
      event(s.id, item.startAt, item.endAt, s.name, s.address || `${s.lat}, ${s.lng}`, s.note);
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
