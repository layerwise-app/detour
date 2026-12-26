import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { config } from '~/config';
import { readTripFile, TripFileError, writeTripFile } from '~/lib/trip/file';
import { planOf } from '~/lib/trip/schedule';
import { applyOp } from '~/lib/trip/ops';
import { imageType, stripMetadata } from '~/lib/trip/image';
import { trip } from './helpers';

const ids = () => {
  let n = 0;
  return () => `n${n++}`;
};
const sample = readFileSync('samples/portugal.json', 'utf8');
const broken = (change: (f: any) => void) => {
  const f = JSON.parse(sample);
  change(f);
  return () => readTripFile(JSON.stringify(f), ids());
};

describe('trip files', () => {
  it.each(config.samples)('%s survives a round trip', (slug) => {
    const a = readTripFile(readFileSync(`samples/${slug}.json`, 'utf8'), ids());
    const b = readTripFile(writeTripFile(a), ids());
    expect(writeTripFile(b)).toBe(writeTripFile(a));
    for (const [i, d] of a.days.entries())
      expect(planOf(b, b.days[i]!.id)!.items.map((x) => [x.stop.name, x.startAt, x.endAt])).toEqual(planOf(a, d.id)!.items.map((x) => [x.stop.name, x.startAt, x.endAt]));
    expect(b.votes).toHaveLength(a.votes.length);
    expect(b.expenses.length).toBe(a.expenses.length);
  });
  it('refuses broken files with a sentence that says where', () => {
    for (const text of ['', '{', '[]', '"trip"', 'null', '{"detour":2}', sample.slice(0, 900)]) expect(() => readTripFile(text, ids())).toThrow(TripFileError);
    expect(broken((f) => (f.days[1].date = '2026-02-31'))).toThrow(/days/);
    expect(broken((f) => (f.days[0].stops[0].at = [138, -9]))).toThrow(TripFileError);
    expect(broken((f) => (f.days[1].date = f.days[0].date))).toThrow(TripFileError);
    expect(broken((f) => (f.travelers = []))).toThrow(TripFileError);
    expect(() => readTripFile('x'.repeat(config.limits.tripFileBytes + 1), ids())).toThrow(/too large/);
  });
  it('takes scripts and control characters out of every text', () => {
    const f = JSON.parse(sample);
    f.name = 'Trip<script>alert(1)</script>';
    f.days[0].stops[0].note = 'Hi<img src=x onerror=alert(1)>\u0000\u202e there';
    const doc = readTripFile(JSON.stringify(f), ids());
    const all = JSON.stringify(doc);
    for (const bad of ['<script', '<img', 'onerror=', '\\u0000', '\u0000', '\u202e']) expect(all).not.toContain(bad);
    expect(doc.trip.name).toMatch(/^Trip/);
  });
  it('cleans edits the same way', () => {
    const doc = applyOp(trip(), { t: 'set', entity: 'day', id: 'd1', fields: { note: 'a <b>bold</b> <script src=//x></script>plan, 3 < 4' } }, { id: 'ana', role: 'planner' });
    expect(doc.days[0]!.note).not.toMatch(/<\/?(script|b)/);
    expect(doc.days[0]!.note).toContain('3 < 4');
  });
});

describe('newer fields', () => {
  it('go out and come back: short names, the small line, and the moment for Today', () => {
    const doc = readTripFile(sample, ids());
    const back = readTripFile(writeTripFile(doc), ids());
    expect(back.trip.moment).toEqual({ date: '2026-05-11', min: 690 });
    expect(back.trip.finePrint).toBe(doc.trip.finePrint);
    expect(back.stops.map((s) => s.short)).toEqual(doc.stops.map((s) => s.short));
  });
  it('a new name drops the old short one', () => {
    const doc = readTripFile(sample, ids());
    const s = doc.stops.find((x) => x.short)!;
    const renamed = applyOp(doc, { t: 'set', entity: 'stop', id: s.id, fields: { name: 'Somewhere else' } }, { id: '', role: 'planner' });
    expect(renamed.stops.find((x) => x.id === s.id)!.short).toBeNull();
  });
});

describe('photos', () => {
  const bytes = (...parts: (number[] | string)[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
  it('knows 3 formats by content, not by name', () => {
    expect(imageType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(imageType(bytes('RIFF', [0, 0, 0, 0], 'WEBP'))).toBe('webp');
    for (const bad of ['<svg onload=alert(1)>', 'GIF89a', '<html>']) expect(imageType(bytes(bad))).toBeNull();
  });
  it('removes the location from a JPEG and keeps the picture', () => {
    const exif = bytes('Exif', [0, 0], 'GPSLatitude 38.69');
    const jpeg = bytes([0xff, 0xd8, 0xff, 0xe1, 0, exif.length + 2], [...exif], [0xff, 0xdb, 0, 4, 1, 2, 0xff, 0xda, 0, 2, 9, 8, 7, 0xff, 0xd9]);
    const clean = stripMetadata(jpeg);
    expect(new TextDecoder('latin1').decode(clean)).not.toContain('GPS');
    expect(Array.from(clean.slice(-7))).toEqual([0, 2, 9, 8, 7, 0xff, 0xd9]);
  });
});
