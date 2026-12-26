import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { dropIndex, layoutRibbon, legPath, northOn, spread, type RibbonSize } from '~/lib/ribbon';
import { distanceText, compassWord } from '~/lib/trip/geo';
import { dayShift, planDay, type Context, type DayPlan, type Timed } from '~/lib/trip/schedule';
import { clockAt, duration, weekday } from '~/lib/trip/time';
import type { Day, Mode, Stop } from '~/lib/trip/types';
import { legStyle, MARGIN, North, Paper, Scenery } from './art';
import { useGlide } from './use-glide';

export const SIZES = {
  desk: { width: 460, scale: 1.12, center: 186, swing: 46, label: 160 },
  phone: { width: 356, scale: 1.12, center: 126, swing: 28, label: 146 },
  read: { width: 440, scale: 1.02, center: 176, swing: 44, label: 156 },
  print: { width: 420, scale: 0.98, center: 166, swing: 42, label: 154 }
} satisfies Record<string, RibbonSize>;

export const VERB: Record<Mode, string> = {
  walk: 'Walk', bike: 'Bike', transit: 'Ride', train: 'Train', car: 'Drive', ferry: 'Ferry', flight: 'Fly'
};

export type Drag = { id: string; x: number; y: number };
export type RibbonProps = {
  day: Day;
  stops: Stop[];
  ctx: Context;
  size: RibbonSize;
  selected?: string | null;
  starred?: ReadonlyMap<string, string[]>;
  photos?: ReadonlySet<string>;
  /** Missing on read-only strips. `index` counts the other stops of the day. */
  onMove?: (id: string, index: number) => void;
  onSelect?: (id: string) => void;
  /** Lets a dragged stop leave the strip. Returns true when the target takes it. */
  onDragOut?: (drag: Drag, phase: 'move' | 'drop' | 'cancel') => boolean;
  /** Left and right arrow keys while a stop is picked up. */
  onMoveDay?: (id: string, by: -1 | 1) => void;
  /** An idea hovering over the strip, already turned into a stop. */
  guest?: { stop: Stop; index: number } | null;
  flapNote?: ReactNode;
};

const TOP = 22;
const BOTTOM = 30;

export function Ribbon(props: RibbonProps) {
  const { day, stops, ctx, size, selected, starred, onMove, onSelect, onDragOut, onMoveDay, guest } = props;
  const box = useRef<HTMLDivElement>(null);
  const help = useId();
  const [held, setHeld] = useState<{ id: string; index: number; y: number; dx: number; out: boolean; by: 'pointer' | 'keys' } | null>(null);
  const [said, setSaid] = useState('');

  const others = useMemo(() => (held ? stops.filter((s) => s.id !== held.id) : stops), [held, stops]);
  const order = useMemo(() => {
    if (guest) return [...stops.slice(0, guest.index), guest.stop, ...stops.slice(guest.index)];
    if (!held) return stops;
    if (held.out) return others;
    const moving = stops.find((s) => s.id === held.id);
    return moving ? [...others.slice(0, held.index), moving, ...others.slice(held.index)] : stops;
  }, [stops, others, held, guest]);
  const plan = useMemo(() => planDay(day, order, ctx), [day, order, ctx]);
  const layout = useMemo(() => layoutRibbon(plan, size), [plan, size]);

  const flap = layout.extra > 1 ? Math.max(92, 62 + Math.min(6, plan.items.filter((i) => i.endAt > plan.limitAt).length) * 24, Math.min(210, layout.extra + 34)) : 0;
  const { knots } = layout;
  const boxes = knots.map((k, i) => ({
    at: (k.start + k.end) / 2,
    size: labelHeight(plan.items[i]!, size)
  }));
  const spots = spread(boxes, 2, layout.height + layout.extra + 10);

  // Hills and woods step aside for rivers and the words about the way.
  const talk = plan.items.flatMap((item, i) => (item.leg && item.leg.minutes * size.scale >= 13 && item.leg.meters >= 30 ? [(knots[i - 1]!.end + knots[i]!.arrive) / 2] : []));
  const wet = layout.things.filter((t) => t.side < 0 && (t.kind === 'river' || t.kind === 'water'));
  const taken: number[] = [];
  const things = layout.things.map((t) => {
    const y = Math.max(40, Math.min(layout.height - 30, t.at));
    if (t.side > 0 || t.kind === 'river' || t.kind === 'water') return { ...t, y };
    const free = [0, 64, -64, 96, -96, 130, -130, 170, -170].map((d) => y + d)
      .find((v) => v > 40 && v < layout.height - 40 && talk.every((o) => Math.abs(o - v) > 58) && wet.every((w) => Math.abs(w.at - v) > w.span / 2 + 34) && taken.every((o) => Math.abs(o - v) > 84));
    if (free !== undefined) taken.push(free);
    return { ...t, y: free ?? null };
  }).filter((t): t is typeof t & { y: number } => t.y !== null);

  const target: Record<string, number> = { height: layout.height, flap };
  knots.forEach((k, i) => {
    target[`${k.id}.x`] = k.x;
    target[`${k.id}.a`] = k.arrive;
    target[`${k.id}.s`] = k.start;
    target[`${k.id}.e`] = k.end;
    target[`${k.id}.l`] = spots[i]!;
  });
  const pinned: Record<string, number> = {};
  if (held?.by === 'pointer' && !held.out) {
    const k = knots.find((n) => n.id === held.id);
    if (k) {
      const half = (k.end - k.start) / 2;
      pinned[`${k.id}.x`] = Math.max(-size.center + 20, Math.min(size.width - size.center - 20, k.x + held.dx));
      pinned[`${k.id}.a`] = Math.min(held.y - half, held.y);
      pinned[`${k.id}.s`] = held.y - half;
      pinned[`${k.id}.e`] = held.y + half;
      pinned[`${k.id}.l`] = held.y;
    }
  }
  const g = useGlide(target, pinned);
  const v = (id: string, part: string) => g[`${id}.${part}`] ?? target[`${id}.${part}`] ?? 0;

  const height = g.height ?? layout.height;
  const flapH = g.flap ?? flap;
  const total = height + flapH + TOP + BOTTOM;
  const down = (y: number) => total - BOTTOM - y;
  const cx = (id: string) => size.center + v(id, 'x');

  const grab = useRef<{ id: string; startX: number; startY: number; offset: number; moved: boolean } | null>(null);
  const toStrip = (clientY: number) => {
    const rect = box.current!.getBoundingClientRect();
    return rect.height - BOTTOM - (clientY - rect.top);
  };
  const hangsOn = (s: Stop) => (s.transportId ? ctx.transports.get(s.transportId) : undefined);

  const pointerDown = (e: PointerEvent<HTMLElement>, item: Timed) => {
    if (!onMove || e.button !== 0) return;
    const ride = hangsOn(item.stop);
    if (ride) {
      setSaid(`${item.stop.name} hangs on a booked ride, ${ride.name}. Change the ride first.`);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = {
      id: item.stop.id, startX: e.clientX, startY: e.clientY, moved: false,
      offset: (v(item.stop.id, 's') + v(item.stop.id, 'e')) / 2 - toStrip(e.clientY)
    };
  };
  const pointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = grab.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 5) return;
    d.moved = true;
    const rect = box.current!.getBoundingClientRect();
    const out = Boolean(onDragOut?.({ id: d.id, x: e.clientX, y: e.clientY }, 'move')) &&
      (e.clientX < rect.left - 12 || e.clientX > rect.right + 12 || e.clientY < rect.top - 40);
    const y = Math.max(0, Math.min(layout.height + layout.extra, toStrip(e.clientY) + d.offset));
    const rest = stops.filter((s) => s.id !== d.id);
    const settled = layoutRibbon(planDay(day, rest, ctx), size).knots;
    const index = dropIndex(settled, y, (i) => Boolean(rest[i]?.transportId));
    setHeld({ id: d.id, index, y, dx: (e.clientX - d.startX) * 0.55, out, by: 'pointer' });
  };
  const pointerUp = (e: PointerEvent<HTMLElement>, cancel = false) => {
    const d = grab.current;
    grab.current = null;
    if (!d) return;
    if (!d.moved) {
      if (!cancel) onSelect?.(d.id);
      return;
    }
    const taken = onDragOut?.({ id: d.id, x: e.clientX, y: e.clientY }, cancel ? 'cancel' : 'drop');
    if (!cancel && held && !(held.out && taken)) onMove?.(d.id, held.index);
    setHeld(null);
  };

  const keys = (e: KeyboardEvent, item: Timed, index: number) => {
    if (!onMove) return;
    const id = item.stop.id;
    if (!held) {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      const ride = hangsOn(item.stop);
      if (ride) return setSaid(`${item.stop.name} hangs on a booked ride, ${ride.name}. Change the ride first.`);
      setHeld({ id, index, y: 0, dx: 0, out: false, by: 'keys' });
      setSaid(`Picked up ${item.stop.name}. Up arrow for later, down arrow for earlier${onMoveDay ? ', left and right for another day' : ''}. Space to drop, Escape to cancel.`);
      return;
    }
    const step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
    if (step) {
      e.preventDefault();
      let next = held.index + step;
      while (next >= 0 && next <= others.length && others[next]?.transportId) next += step;
      if (next < 0 || next > others.length) return;
      setHeld({ ...held, index: next });
      const now = planDay(day, [...others.slice(0, next), item.stop, ...others.slice(next)], ctx);
      const at = now.items[next]!;
      setSaid(`${item.stop.name}, stop ${next + 1} of ${stops.length}, ${clockAt(at.startAt, at.stop.tz)}.${now.works ? '' : ` The day is ${duration(now.over)} too long.`}`);
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && onMoveDay) {
      e.preventDefault();
      setHeld(null);
      onMoveDay(id, e.key === 'ArrowLeft' ? -1 : 1);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      onMove(id, held.index);
      setHeld(null);
      setSaid(`Dropped ${item.stop.name}.`);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      setHeld(null);
      setSaid('Put back where it was.');
    }
  };

  const clockOf = (item: Timed, part: 's' | 'e') => {
    // Times are read off the gliding heights, so the clock runs while the road bends.
    const settled = part === 's' ? item.startAt : item.endAt;
    const goal = target[`${item.stop.id}.${part}`]!;
    const shift = held?.by === 'pointer' && held.id === item.stop.id ? 0 : ((v(item.stop.id, part) - goal) / size.scale) * 60000;
    const t = Math.abs(shift) < 60000 ? settled : settled + Math.round(shift / 300000) * 300000;
    const next = dayShift(t, item.stop.tz, day.date);
    return clockAt(t, item.stop.tz) + (next > 0 ? ` +${next}` : '');
  };

  const { items } = plan;
  const zones = new Set(items.map((i) => i.stop.tz));
  return (
    <div
      ref={box} className='ribbon' data-held={held ? '' : undefined} data-over={plan.works ? undefined : ''}
      style={{ width: size.width, height: total }} role='group'
      aria-label={`${weekday(day.date)}, drawn as a strip. Morning is at the bottom.`}
    >
      <svg width={size.width} height={total} viewBox={`0 0 ${size.width} ${total}`} aria-hidden='true' className='ribbon-art' style={flapH > 1 ? { clipPath: `inset(${TOP + 6}px -24px -24px)` } : undefined}>
        <g transform={`translate(0 ${TOP + flapH})`}>
          <Paper width={size.width} height={height + BOTTOM - 14} />
        </g>
        {flapH > 1 && <rect x='2' y={TOP - 1} width={size.width - 5} height={flapH + 2} fill='var(--paper)' stroke='var(--ink)' strokeWidth='1.5' />}
        {things.map((t) => (
          <Scenery key={t.key} thing={t} y={down(t.y)} x={size.center} width={size.width} room={layout.height * 0.9} />
        ))}
        {layout.hours.map((h) => h.at <= height - 14 && h.at > 8 && (
          <g key={h.at}>
            <line x1='2' x2='13' y1={down(h.at)} y2={down(h.at)} stroke='var(--ink)' strokeWidth='1.2' />
            <text x='17' y={down(h.at) + 4.5} className='ribbon-hour'>{h.label}</text>
          </g>
        ))}
        {items.map((item, i) => {
          const id = item.stop.id;
          const prev = items[i - 1]?.stop.id;
          const from = prev ? { x: cx(prev), y: down(v(prev, 'e') + (item.leg?.wait ?? 0) * size.scale) } : null;
          const to = { x: cx(id), y: down(v(id, 'a')) };
          return (
            <g key={id}>
              {prev && item.leg && item.leg.wait > 0 && (
                <line x1={cx(prev)} x2={cx(prev)} y1={down(v(prev, 'e'))} y2={from!.y} className='ribbon-wait' />
              )}
              {from && item.leg && legStyle(item.leg.mode, size.scale).map((style, j) => (
                <path key={j} d={legPath(from, to)} fill='none' {...style} />
              ))}
              {item.wait > 0 && <line x1={cx(id)} x2={cx(id)} y1={down(v(id, 'a'))} y2={down(v(id, 's'))} className='ribbon-wait' />}
            </g>
          );
        })}
        {items.map((item) => {
          const id = item.stop.id;
          const [y1, y2] = [down(v(id, 'e')), down(v(id, 's'))];
          const h = Math.max(7, y2 - y1);
          const w = item.stop.kind === 'station' ? 13 : item.stop.kind === 'stay' ? 17 : 22;
          return (
            <g key={id} className={held?.id === id || guest?.stop.id === id ? 'ribbon-lifted' : undefined}>
              <Town x={cx(id)} y={y2 - h} w={w} h={h} kind={item.stop.kind} bad={Boolean(item.problem)} />
              <line x1={cx(id)} x2={cx(id)} y1={y2} y2={y2 - h} stroke='var(--route)' strokeWidth='7' />
              {item.stop.fixedAt !== null && <line x1={cx(id) - w - 5} x2={cx(id) + w + 5} y1={down(v(id, 's'))} y2={down(v(id, 's'))} stroke='var(--ink)' strokeWidth='3' />}
              <Leader x={cx(id) + w + 4} y={down((v(id, 's') + v(id, 'e')) / 2)} to={{ x: size.width - size.label - MARGIN - 8, y: down(v(id, 'l')) }} />
            </g>
          );
        })}
        {items.map((item, i) => {
          const prev = items[i - 1];
          if (!item.leg || !prev || item.leg.minutes * size.scale < 26 || item.leg.meters < 30) return null;
          const y = (down(v(prev.stop.id, 'e')) + down(v(item.stop.id, 'a'))) / 2;
          return <North key={item.stop.id} x={size.center - size.swing - 34} y={y} angle={northOn(item)} />;
        })}
      </svg>

      {things.map((t) => {
        // On the left, the name of a lake keeps clear of the words about the way.
        const near = t.kind === 'water' && t.side < 0 ? talk.find((o) => Math.abs(o - t.y) < 44) : undefined;
        const y = down(near === undefined ? t.y : near + (t.y >= near ? 44 : -44));
        return (
          <span key={t.key} className={`ribbon-thing is-${t.kind}`} aria-hidden='true'
            data-side={t.side < 0 ? 'left' : 'right'} style={{ top: t.kind === 'river' ? y - t.span / 2 + 72 : y, ...(t.side < 0 ? t.kind === 'river' ? { left: 58 } : { left: 34, width: size.center - size.swing - 40 } : { right: 6 }) }}>
            {t.name}
          </span>
        );
      })}

      <ol className='ribbon-stops'>
        {items.map((item, i) => {
          const s = item.stop;
          const mid = down((v(s.id, 's') + v(s.id, 'e')) / 2);
          const h = Math.max(30, v(s.id, 'e') - v(s.id, 's') + 10);
          const stars = starred?.get(s.id);
          const isHeld = held?.id === s.id;
          return (
            <li key={s.id} style={flapH > 1 && !isHeld && down(v(s.id, 'l')) < TOP + flapH ? { visibility: 'hidden' } : undefined}>
              {item.leg && <LegText item={item} prev={items[i - 1]!} y={(down(v(items[i - 1]!.stop.id, 'e')) + down(v(s.id, 'a'))) / 2} size={size} />}
              {onMove && (
                <button
                  type='button' className='ribbon-grip' style={{ left: cx(s.id) - 24, top: mid - h / 2, height: h }}
                  aria-label={`Move ${s.name}`} aria-pressed={isHeld} aria-describedby={help}
                  onPointerDown={(e) => pointerDown(e, item)} onPointerMove={pointerMove} onPointerUp={(e) => pointerUp(e)}
                  onPointerCancel={(e) => pointerUp(e, true)} onKeyDown={(e) => keys(e, item, i)}
                  onBlur={() => held?.by === 'keys' && setHeld(null)}
                />
              )}
              <Label
                item={item} style={{ top: down(v(s.id, 'l')), right: MARGIN, width: size.label, minHeight: labelHeight(item, size) }}
                held={isHeld || guest?.stop.id === s.id} selected={selected === s.id} onSelect={onSelect && (() => onSelect(s.id))}
                start={clockOf(item, 's')} end={clockOf(item, 'e')} stars={stars} zone={zones.size > 1 ? zoneName(item) : ''}
              />
            </li>
          );
        })}
      </ol>

      <p className='ribbon-start' style={{ top: total - 13 }}>Start here, {clockAt(plan.startAt, items[0]?.stop.tz ?? 'UTC')}</p>
      {flapH > 1 ? (
        <Flap plan={plan} top={TOP - 6} height={flapH} width={size.width} note={props.flapNote} onSelect={onSelect} />
      ) : (
        <p className='ribbon-end' style={{ top: TOP - 19 }}>{clockAt(plan.limitAt, items.at(-1)?.stop.tz ?? 'UTC')}, call it a day</p>
      )}
      <p id={help} className='sr-only'>Press Space to pick up. Up arrow moves it later, down arrow earlier.</p>
      <p className='sr-only' aria-live='assertive'>{said}</p>
    </div>
  );
}

function zoneName(item: Timed) {
  return (
    new Intl.DateTimeFormat('en-US', { timeZone: item.stop.tz, timeZoneName: 'short' })
      .formatToParts(item.startAt).find((p) => p.type === 'timeZoneName')?.value ?? ''
  );
}

function labelHeight(item: Timed, size: RibbonSize): number {
  const lines = Math.ceil((item.stop.name.length * 8.1) / size.label);
  return 22 + lines * 17 + (item.problem || item.mealOff ? 15 : 0);
}

function Town({ x, y, w, h, kind, bad }: { x: number; y: number; w: number; h: number; kind: Stop['kind']; bad: boolean }) {
  const fill = bad ? 'var(--paper)' : 'var(--town)';
  const edge = bad ? { stroke: 'var(--route)', strokeWidth: 2.5 } : {};
  if (kind === 'station') return <rect x={x - w} y={y - 2} width={w * 2} height={h + 4} fill={bad ? fill : 'var(--ink)'} {...edge} />;
  if (kind === 'stay') return <path d={`M${x - w} ${y + h + 2}V${y + 2}L${x} ${y - 8}L${x + w} ${y + 2}V${y + h + 2}Z`} fill={fill} {...edge} />;
  return <path fill={fill} {...edge} d={townPlan(x, y - 2, w, h + 4)} />;
}

/** The outline of a town as a road map prints it: blocks of different depth along the road. */
function townPlan(x: number, y: number, w: number, h: number): string {
  const rows = Math.max(1, Math.round(h / 17));
  const row = h / rows;
  const deep = (i: number, side: number) => w * (0.72 + 0.62 * Math.abs(Math.sin(i * 2.4 + side * 1.7 + rows)));
  const right = Array.from({ length: rows }, (_, i) => `H${(x + deep(i, 1)).toFixed(1)}V${(y + (i + 1) * row).toFixed(1)}`).join('');
  const left = Array.from({ length: rows }, (_, i) => `H${(x - deep(rows - 1 - i, 0)).toFixed(1)}V${(y + (rows - 1 - i) * row).toFixed(1)}`).join('');
  return `M${x} ${y}${right}${left}Z`;
}

function Leader({ x, y, to }: { x: number; y: number; to: { x: number; y: number } }) {
  if (to.x - x < 6) return null;
  return <polyline points={`${x + 4},${y} ${to.x - 10},${to.y} ${to.x},${to.y}`} fill='none' stroke='var(--ink)' strokeWidth='0.9' />;
}

export function legWords(item: Timed): string {
  const { leg } = item;
  if (!leg || leg.meters < 30) return '';
  if (leg.transport) return `${leg.transport.name}, ${duration(leg.minutes)}`;
  return `${VERB[leg.mode]} ${leg.about ? 'about ' : ''}${duration(leg.minutes)}`;
}

function LegText({ item, prev, y, size }: { item: Timed; prev: Timed; y: number; size: RibbonSize }) {
  const leg = item.leg!;
  const words = legWords(item);
  if (!words) return null;
  const wait = leg.wait ? `, after ${duration(leg.wait)} at ${prev.stop.name}` : '';
  const tall = leg.minutes * size.scale;
  return (
    <span className={tall < 13 ? 'sr-only' : 'ribbon-leg'} style={tall < 13 ? undefined : { top: y, right: size.width - size.center + size.swing + (tall < 26 ? 12 : 54), maxWidth: Math.max(46, size.center - size.swing - (tall < 26 ? 46 : 88)) }}>
      <span className='ribbon-leg-words'>{words}</span><span className='sr-only'>{wait}, {distanceText(leg.meters)} {compassWord(leg.heading)}</span>
    </span>
  );
}

function Label({ item, style, held, selected, onSelect, start, end, stars, zone }: {
  item: Timed; style: { top: number; right: number; width: number; minHeight: number }; held: boolean; selected: boolean;
  onSelect?: () => void; start: string; end: string; stars?: string[]; zone: string;
}) {
  const { stop, problem } = item;
  const body = (
    <>
      <span className='ribbon-name'>
        {stop.name}
        {stars?.length ? <span className='star-mark' title={`Starred by ${stars.join(' and ')}`}><StarShape /><span className='sr-only'>, starred by {stars.join(' and ')}</span></span> : null}
      </span>
      <span className='ribbon-time'>
        {start}{stop.minutes ? <> <span className='to'>to</span> {end}</> : null}{zone ? ` ${zone}` : ''}
      </span>
      {problem && problem.kind !== 'over' ? (
        <span className='ribbon-bad'>
          {problem.kind === 'late' ? `${duration(problem.by)} late` : problem.kind === 'missed' ? `Ride left ${duration(problem.by)} earlier` : `Closes ${duration(problem.by)} too soon`}
        </span>
      ) : item.mealOff ? <span className='ribbon-bad'>Late for {stop.meal}</span> : null}
    </>
  );
  const props = { className: 'ribbon-label', style, 'data-held': held ? '' : undefined, 'data-selected': selected ? '' : undefined };
  return onSelect ? (
    <button type='button' {...props} onClick={onSelect} aria-current={selected || undefined}>{body}</button>
  ) : <span {...props}>{body}</span>;
}

export function StarShape() {
  return (
    <svg viewBox='0 0 20 20' width='15' height='15' aria-hidden='true'>
      <path d='M10 .8l2.7 6 6.5.7-4.9 4.3 1.4 6.4L10 14.9l-5.7 3.3 1.4-6.4L.8 7.5l6.5-.7z' fill='var(--route)' />
    </svg>
  );
}

/** The end of the strip, folded back down because the page has run out. */
function Flap({ plan, top, height, width, note, onSelect }: { plan: DayPlan; top: number; height: number; width: number; note?: ReactNode; onSelect?: (id: string) => void }) {
  const beyond = plan.items.filter((i) => i.endAt > plan.limitAt);
  return (
    <div className='flap' style={{ top, height: height + 14, width: width + 18 }}>
      <svg width={width + 18} height={height + 14} aria-hidden='true'>
        <polygon points={`2,4 ${width - 2},4 ${width + 13},${height + 3} 11,${height + 12}`} fill='var(--ink)' />
        <polygon points={`2,2 ${width - 2},2 ${width + 10},${height} 8,${height + 9}`} fill='var(--town)' stroke='var(--ink)' strokeWidth='1.5' />
        <line x1='2' x2={width - 2} y1='9' y2='9' stroke='var(--ink)' strokeWidth='1' strokeDasharray='3 4' />
      </svg>
      <div className='flap-words'>
        <strong>{duration(plan.over)} does not fit</strong>
        <span>
          {beyond.slice(0, 5).map((i) => (
            <span key={i.stop.id}>
              {onSelect ? <button type='button' onClick={() => onSelect(i.stop.id)}>{i.stop.name}</button> : i.stop.name} until {clockAt(i.endAt, i.stop.tz)}
            </span>
          ))}
          {beyond.length > 5 && <span>and {beyond.length - 5} more</span>}
        </span>
        {note}
      </div>
    </div>
  );
}

/** A whole day, small. Used side by side, like the strips on a map plate. */
export function MiniRibbon({ plan, width = 118, scale = 0.5, names = 3 }: { plan: DayPlan; width?: number; scale?: number; names?: number }) {
  const size = useMemo(() => ({ width, scale, center: width / 2, swing: width * 0.17, label: 0 }), [width, scale]);
  const layout = useMemo(() => layoutRibbon(plan, size), [plan, size]);
  const h = Math.min(layout.height, layout.height + 0) + 14;
  const down = (y: number) => h - 8 - Math.min(y, layout.height);
  const by = new Map(layout.knots.map((k) => [k.id, k]));
  const labels = useMemo(() => {
    const worth = plan.items.filter((i) => i.stop.kind !== 'stay' && i.stop.kind !== 'food')
      .sort((a, b) => b.stop.minutes - a.stop.minutes).slice(0, names).sort((a, b) => a.startAt - b.startAt);
    const at = spread(worth.map((i) => ({ at: (by.get(i.stop.id)!.start + by.get(i.stop.id)!.end) / 2, size: 25 })), 0, layout.height);
    return worth.map((i, n) => ({ id: i.stop.id, name: shorten(i.stop.name), y: at[n]!, side: by.get(i.stop.id)!.x > 0 ? -1 : 1 }));
    // `by` is rebuilt with `layout`.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, layout, names]);
  return (
    <svg className='mini' width={width} height={h} viewBox={`0 0 ${width} ${h}`} aria-hidden='true'>
      <Paper width={width} height={h} panel={74} />
      {layout.things.map((t) => <Scenery key={t.key} thing={t} y={down(Math.max(24, Math.min(layout.height - 20, t.at)))} x={size.center} width={width} room={90} small />)}
      {plan.items.map((item, i) => {
        const k = by.get(item.stop.id)!;
        const p = i ? by.get(plan.items[i - 1]!.stop.id)! : null;
        return p && item.leg ? legStyle(item.leg.mode, 1.6).map((style, j) => (
          <path key={`${k.id}${j}`} d={legPath({ x: size.center + p.x, y: down(p.end) }, { x: size.center + k.x, y: down(k.start) })} fill='none' {...style} strokeWidth={style.strokeWidth * 0.62} />
        )) : null;
      })}
      {layout.knots.map((k, i) => {
        const [y1, y2] = [down(k.end), down(k.start)];
        return (
          <g key={k.id}>
            <Town x={size.center + k.x} y={Math.min(y1, y2 - 4)} w={plan.items[i]!.stop.kind === 'food' ? 7 : 11} h={Math.max(4, y2 - y1)} kind={plan.items[i]!.stop.kind} bad={false} />
            <line x1={size.center + k.x} x2={size.center + k.x} y1={y2} y2={Math.min(y1, y2 - 4)} stroke='var(--route)' strokeWidth='3.5' />
          </g>
        );
      })}
      {labels.map((l) => (
        <text key={l.id} className='mini-name' x={size.center + by.get(l.id)!.x + l.side * 12} y={down(l.y)} textAnchor={l.side < 0 ? 'end' : 'start'}>
          {l.name.map((line, n) => <tspan key={line} x={size.center + by.get(l.id)!.x + l.side * 12} dy={n ? 11 : l.name.length > 1 ? -2 : 4}>{line}</tspan>)}
        </text>
      ))}
    </svg>
  );
}

function shorten(name: string): string[] {
  const words = name.replace(/\s*\(.*\)|,.*$/g, '').split(' ').filter((w) => !/^(de|da|do|the|of)$/i.test(w));
  const lines: string[] = [];
  for (const w of words) {
    if (lines.length && (lines.at(-1)! + ' ' + w).length <= 9) lines[lines.length - 1] += ` ${w}`;
    else lines.push(w);
  }
  return lines.slice(0, 2);
}

/** Where something held at `clientY` would land on a strip that is on the page. */
export function indexAt(strip: Element, clientY: number, day: Day, stops: Stop[], ctx: Context, size: RibbonSize): number {
  const rect = strip.getBoundingClientRect();
  const { knots } = layoutRibbon(planDay(day, stops, ctx), size);
  return dropIndex(knots, rect.height - BOTTOM - (clientY - rect.top), (i) => Boolean(stops[i]?.transportId));
}
