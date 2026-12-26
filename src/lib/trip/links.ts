import type { Point } from './geo';

/**
 * Reads coordinates out of what people paste: Google Maps, Apple Maps,
 * OpenStreetMap, geo: links, and plain or degree-minute coordinates.
 * Nothing is fetched; short links hide their coordinates, so they get a hint.
 */
export type LinkResult = { point: Point; name: string } | { error: string };

const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)';
const PAIR = new RegExp(`^\\s*(?:loc:)?${NUM}\\s*,\\s*${NUM}(?:\\s*\\(.*\\))?\\s*$`);

function point(lat: unknown, lng: unknown, name = ''): LinkResult | null {
  const [a, b] = [Number(lat), Number(lng)];
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  return { point: { lat: a, lng: b }, name };
}
const pair = (text: string | null, name = '') => {
  const m = text ? PAIR.exec(text) : null;
  return m ? point(m[1], m[2], name) : null;
};
const words = (text: string) => {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' ')).trim();
  } catch {
    return '';
  }
};

export function readMapLink(input: string): LinkResult {
  const text = input.trim().slice(0, 4000);
  if (!text) return { error: 'Paste a map link or coordinates.' };

  const plain = pair(text);
  if (plain) return plain;

  const dms = /^(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(?:(\d{1,2}(?:\.\d+)?)\s*["″]\s*)?([NS])[\s,]*(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(?:(\d{1,2}(?:\.\d+)?)\s*["″]\s*)?([EW])$/i.exec(text);
  if (dms) {
    const deg = (d?: string, m?: string, s?: string) => Number(d) + Number(m) / 60 + Number(s ?? 0) / 3600;
    const found = point(
      deg(dms[1], dms[2], dms[3]) * (/s/i.test(dms[4]!) ? -1 : 1),
      deg(dms[5], dms[6], dms[7]) * (/w/i.test(dms[8]!) ? -1 : 1)
    );
    if (found) return found;
  }

  const geo = /^geo:([^?;]+)[^?]*(?:\?(.*))?$/i.exec(text);
  if (geo) {
    const q = new URLSearchParams(geo[2] ?? '').get('q') ?? '';
    const label = /\(([^)]*)\)\s*$/.exec(q)?.[1] ?? '';
    // geo:0,0?q=lat,lng(Name) is how Android shares a pin.
    const found = pair(q.replace(/\([^)]*\)\s*$/, ''), label) ?? pair(geo[1]!, label);
    if (found) return found;
  }

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { error: 'That is not a map link or coordinates. Try something like 38.7139, -9.1334.' };
  }
  if (!/^https?:$/.test(url.protocol)) return { error: 'That link does not point to a map.' };
  const host = url.hostname.replace(/^www\./, '');
  const q = url.searchParams;

  if (/^(maps\.app\.goo\.gl|goo\.gl|osm\.org|maps\.apple)$/.test(host) && !q.size && !url.hash)
    return { error: 'Short links hide the coordinates. Open it, then copy the long address from the browser.' };

  if (/(^|\.)google\.[a-z.]+$/.test(host)) {
    const name = words(/\/place\/([^/@]+)/.exec(url.pathname)?.[1] ?? '');
    const label = PAIR.test(name) || /°/.test(name) ? '' : name;
    // !3d…!4d… is the pin; @… is only where the map was looking.
    const pin = [...url.href.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)].at(-1);
    const seen = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(url.pathname);
    const found =
      (pin && point(pin[1], pin[2], label)) ??
      pair(q.get('query')) ?? pair(q.get('q')) ?? pair(q.get('destination')) ?? pair(q.get('ll'), label) ??
      (seen && point(seen[1], seen[2], label));
    if (found) return found;
  }
  if (host === 'maps.apple.com') {
    const name = words(q.get('name') ?? q.get('q') ?? '');
    const found =
      pair(q.get('coordinate'), name) ?? pair(q.get('ll'), PAIR.test(name) ? '' : name) ?? pair(q.get('q')) ??
      pair(q.get('daddr')) ?? pair(q.get('sll'), name);
    if (found) return found;
  }
  if (host.endsWith('openstreetmap.org') || host === 'osm.org') {
    const hash = /map=\d+(?:\.\d+)?\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/.exec(url.hash);
    const found =
      (q.has('mlat') && point(q.get('mlat'), q.get('mlon'))) || (hash && point(hash[1], hash[2]));
    if (found) return found;
  }
  return { error: 'No coordinates in that link. Open the place on the map first, then copy the address.' };
}
