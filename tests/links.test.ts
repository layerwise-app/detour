import { describe, expect, it } from 'vitest';
import { readMapLink } from '~/lib/trip/links';

const at = (lat: number, lng: number, name = '') => ({ point: { lat, lng }, name });

describe('map links', () => {
  it.each([
    ['Google, a place', 'https://www.google.com/maps/place/Torre+de+Bel%C3%A9m/@38.69,-9.21,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d38.6916!4d-9.216', at(38.6916, -9.216, 'Torre de Belém')],
    ['Google, a search', 'https://www.google.com/maps/search/?api=1&query=38.6916%2C-9.216', at(38.6916, -9.216)],
    ['Apple', 'https://maps.apple.com/?ll=38.6916,-9.216&q=Bel%C3%A9m%20Tower', at(38.6916, -9.216, 'Belém Tower')],
    ['OpenStreetMap, a marker', 'https://www.openstreetmap.org/?mlat=38.6916&mlon=-9.216#map=17/38.7/-9.2', at(38.6916, -9.216)],
    ['OpenStreetMap, a view', 'https://www.openstreetmap.org/#map=17/38.6916/-9.216', at(38.6916, -9.216)],
    ['geo:', 'geo:0,0?q=38.6916,-9.216(Torre)', at(38.6916, -9.216, 'Torre')],
    ['plain numbers', ' 38.6916, -9.2160 ', at(38.6916, -9.216)]
  ])('%s', (_, link, wanted) => expect(readMapLink(link)).toEqual(wanted));
  it('degrees and minutes', () => {
    const r = readMapLink('38°41\'29.8"N 9°12\'57.6"W') as { point: { lat: number; lng: number } };
    expect(r.point.lat).toBeCloseTo(38.69161, 4);
    expect(r.point.lng).toBeCloseTo(-9.216, 4);
  });
  it.each(['', 'https://maps.app.goo.gl/abc123', 'javascript:alert(1)', 'https://example.com/?ll=1,2', '91, 10', '10, 181', 'https://www.google.com/maps'])('says no to %s', (bad) =>
    expect(readMapLink(bad)).toHaveProperty('error'));
});
