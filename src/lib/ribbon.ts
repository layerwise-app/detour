import { bearing, distance, turn, type Point } from './trip/geo';
import type { DayPlan, Timed } from './trip/schedule';
import { localMinutes, toUtc } from './trip/time';
import type { Beside } from './trip/types';

/**
 * Geometry of a day strip. Morning is at the bottom and you always travel up,
 * so every leg is turned until its heading points up the page; what is left of
 * the real shape is how far the road swings at each turn. Height is time.
 */
export type RibbonSize = { width: number; scale: number; center: number; swing: number; label: number };

export type Knot = {
  id: string;
  /** Sideways offset from the center line. */
  x: number;
  /** Heights above the start of the strip, in px. `arrive` to `start` is waiting. */
  arrive: number;
  start: number;
  end: number;
};

export type SideThing = Beside & { side: -1 | 1; at: number; key: string; /** Height in px that rivers and shores run along the road. */ span: number };

export type RibbonLayout = {
  t0: number;
  /** Height of the page: the day from its start to bedtime. */
  height: number;
  knots: Knot[];
  /** Height of the piece that does not fit. */
  extra: number;
  hours: { at: number; label: string; night: boolean }[];
  things: SideThing[];
};

const MIN = 60000;
/** Letters that fit beside a small strip. A single long word may be longer and is set narrower. */
export const STRIP_LINE = 11;
const LONG_WORD = 15;

/** A place's name on a small strip: whole words on 1 or 2 lines, or "…" at the end. Words are never left out of the middle. */
export function stripName({ name, short }: { name: string; short?: string | null }): string[] {
  const cut = (text: string) => `${text.slice(0, STRIP_LINE - 1).replace(/[\s,.;:-]+$/, '')}…`;
  const fits = (line: string) => line.length <= STRIP_LINE || (line.length <= LONG_WORD && !line.includes(' '));
  const words = (short || name).trim().split(/\s+/);
  const lines: string[] = [];
  for (const [i, word] of words.entries()) {
    const last = lines.at(-1);
    if (last && `${last} ${word}`.length <= STRIP_LINE) lines[lines.length - 1] = `${last} ${word}`;
    else if (lines.length < 2) lines.push(word);
    else return [lines[0]!, cut(`${last} ${words.slice(i).join(' ')}`)];
  }
  return lines.map((l) => (fits(l) ? l : cut(l)));
}

export function sideOf(a: Point, b: Point, thing: Point): { side: -1 | 1; along: number } {
  const k = Math.cos((a.lat * Math.PI) / 180);
  const [ux, uy] = [(b.lng - a.lng) * k, b.lat - a.lat];
  const [vx, vy] = [(thing.lng - a.lng) * k, thing.lat - a.lat];
  const len = ux * ux + uy * uy;
  return { side: ux * vy - uy * vx > 0 ? -1 : 1, along: len ? (ux * vx + uy * vy) / len : 0.5 };
}

export function layoutRibbon(plan: DayPlan, size: RibbonSize): RibbonLayout {
  const { items } = plan;
  const tz = items[0]?.stop.tz ?? 'UTC';
  const t0 = plan.startAt;
  const px = (t: number) => ((t - t0) / MIN) * size.scale;
  const height = Math.max(240 * size.scale, px(plan.limitAt));

  let x = 0;
  let heading: number | null = null;
  const knots = items.map((item): Knot => {
    if (item.leg && item.leg.meters > 30) {
      const h = item.leg.heading;
      // Long legs swing the road further than a walk around the corner.
      const reach = Math.min(1, 0.35 + Math.log10(1 + item.leg.meters / 300) / 2.4);
      const bend = heading === null ? 0.4 : Math.sin((turn(heading, h) * Math.PI) / 180);
      x = x * 0.25 + bend * reach * size.swing;
      x = Math.max(-size.swing, Math.min(size.swing, x));
      heading = h;
    }
    return { id: item.stop.id, x, arrive: px(item.arriveAt), start: px(item.startAt), end: px(item.endAt) };
  });

  const seen = items.flatMap((item, i): SideThing[] =>
    item.stop.beside.map((b, j) => {
      const prev = items[i - 1];
      const next = items[i + 1];
      const [from, to] = prev && distance(prev.stop, item.stop) > 60 ? [prev, item] : [item, next ?? item];
      const { side, along } = sideOf(from.stop, to.stop, b);
      const lo = px(from.endAt);
      const hi = px(to.arriveAt);
      return { ...b, side, at: lo + Math.max(0.05, Math.min(0.95, along)) * (hi - lo), key: `${item.stop.id}-${j}`, span: 150 };
    })
  );
  // The same river seen twice from the same side is 1 river that keeps you company.
  const things: SideThing[] = [];
  for (const t of seen) {
    const same = things.find((o) => o.name === t.name && o.kind === t.kind && o.side === t.side);
    if (!same) things.push({ ...t });
    else if (t.kind === 'river' || t.kind === 'water') {
      const [lo, hi] = [Math.min(same.at - same.span / 2, t.at - 75), Math.max(same.at + same.span / 2, t.at + 75)];
      same.at = (lo + hi) / 2;
      same.span = hi - lo;
    }
  }

  const hours: RibbonLayout['hours'] = [];
  const day = plan.day.date;
  const last = plan.limitAt + (plan.over ? plan.over * MIN : 0);
  for (let h = Math.ceil(localMinutes(t0, tz) / 60); h < 60; h++) {
    const t = toUtc(day, h * 60, tz);
    if (t > last) break;
    if (t < t0) continue;
    hours.push({ at: px(t), label: h % 12 ? String(h % 12) : h % 24 ? 'noon' : 'midnight', night: h >= 24 });
  }
  return { t0, height, knots, extra: Math.max(0, px(plan.endAt) - height), hours, things };
}

/** Pushes labels apart so none overlap, moving each as little as possible. `at` is the label's middle. */
export function spread(wanted: { at: number; size: number }[], lo: number, hi: number): number[] {
  type Group = { from: number; at: number; size: number; items: { shift: number; at: number }[] };
  const groups: Group[] = [];
  const place = (g: Group) => {
    const mean = g.items.reduce((n, i) => n + i.at - i.shift, 0) / g.items.length;
    g.at = Math.max(lo, Math.min(hi - g.size, mean));
  };
  wanted.forEach((w, i) => {
    let g: Group = { from: i, at: 0, size: w.size, items: [{ shift: w.size / 2, at: w.at }] };
    place(g);
    for (let prev = groups.at(-1); prev && prev.at + prev.size > g.at; prev = groups.at(-1)) {
      groups.pop();
      g = { from: prev.from, at: 0, size: prev.size + g.size, items: [...prev.items, ...g.items.map((x) => ({ ...x, shift: x.shift + prev.size }))] };
      place(g);
    }
    groups.push(g);
  });
  return groups.flatMap((g) => g.items.map((i) => g.at + i.shift));
}

/** Where a dragged stop would land: an index into the day without it. */
export function dropIndex(others: readonly Knot[], y: number, blocked: (index: number) => boolean): number {
  let index = 0;
  while (index < others.length && y > (others[index]!.start + others[index]!.end) / 2) index++;
  if (!blocked(index)) return index;
  for (let d = 1; d <= others.length; d++) {
    if (index + d <= others.length && !blocked(index + d)) return index + d;
    if (index - d >= 0 && !blocked(index - d)) return index - d;
  }
  return index;
}

export function legPath(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const bend = (to.y - from.y) * 0.5;
  return `M${from.x.toFixed(1)} ${from.y.toFixed(1)}C${from.x.toFixed(1)} ${(from.y + bend).toFixed(1)} ${to.x.toFixed(1)} ${(to.y - bend).toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
}

/** Where north points on the strip, for a leg whose heading is up. */
export const northOn = (item: Timed) => (item.leg ? -item.leg.heading : 0);
export { bearing };
