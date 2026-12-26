import { config } from '~/config';
import type { Mode } from './types';

export type Point = { lat: number; lng: number };
const RAD = Math.PI / 180;

/** Meters in a straight line. */
export function distance(a: Point, b: Point): number {
  const s =
    Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Degrees clockwise from north. */
export function bearing(a: Point, b: Point): number {
  const dl = (b.lng - a.lng) * RAD;
  const y = Math.sin(dl) * Math.cos(b.lat * RAD);
  const x =
    Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) -
    Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(dl);
  return ((Math.atan2(y, x) / RAD) % 360 + 360) % 360;
}

const WINDS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const compassWord = (deg: number) => WINDS[Math.round(deg / 45) % 8]!;

/** Smallest signed turn from one heading to another, -180 to 180. Positive is right. */
export const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;

export function guessMode(meters: number, far: Mode): Mode {
  return meters <= config.planning.walkUnder ? 'walk' : far;
}

/** A rough travel time in minutes, rounded to 5 above a quarter hour. Never a timetable. */
export function estimateMinutes(meters: number, mode: Mode, pace = 1): number {
  if (meters < 30) return 0;
  const t = config.planning.travel[mode];
  const km = (meters * t.detour) / 1000;
  // City driving is slow; the road opens up with distance.
  const kmh =
    mode === 'car' ? Math.min(t.kmh, 20 + km * 1.5)
    : mode === 'transit' ? Math.min(45, t.kmh + km * 0.6)
    : mode === 'walk' ? t.kmh * pace
    : t.kmh;
  const minutes = (km / kmh) * 60 + t.extra;
  return minutes > 15 ? Math.round(minutes / 5) * 5 : Math.max(1, Math.round(minutes));
}

export function distanceText(meters: number): string {
  if (meters < 950) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1).replace(/\.0$/, '') : Math.round(km)} km`;
}
