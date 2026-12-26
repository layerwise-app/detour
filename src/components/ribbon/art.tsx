import { memo } from 'react';
import type { SideThing } from '~/lib/ribbon';
import type { Mode } from '~/lib/trip/types';

/** Flat printed marks. `y` here already runs down the page. */

/** The folded paper: panels like a concertina, each turned a little from the last. */
export const Paper = memo(function Paper({ width, height, panel = 148 }: { width: number; height: number; panel?: number }) {
  const n = Math.max(2, Math.round(height / panel));
  const h = height / n;
  const jog = (i: number) => (i % 2 ? 7 : 1);
  const edge = Array.from({ length: n + 1 }, (_, i) => ({ y: height - i * h, l: jog(i), r: width - jog(i + 1) }));
  const outline = [...edge.map((e) => `${e.l},${e.y.toFixed(1)}`), ...edge.toReversed().map((e) => `${e.r},${e.y.toFixed(1)}`)].join(' ');
  return (
    <g>
      <polygon points={outline} fill='var(--paper)' />
      {edge.slice(0, -1).map((e, i) => {
        const next = edge[i + 1]!;
        return i % 2 ? (
          <polygon key={e.y} points={`${e.l},${e.y} ${e.r},${e.y} ${next.r},${next.y} ${next.l},${next.y}`} fill='var(--fold-soft)' />
        ) : null;
      })}
      {edge.slice(1, -1).map((e) => (
        <line key={e.y} x1={e.l} x2={e.r} y1={e.y} y2={e.y} stroke='var(--rule)' strokeWidth='1' />
      ))}
      <polyline points={edge.map((e) => `${e.l},${e.y}`).join(' ')} fill='none' stroke='var(--ink)' strokeWidth='1.5' />
      <polyline points={edge.map((e) => `${e.r},${e.y}`).join(' ')} fill='none' stroke='var(--ink)' strokeWidth='1.5' />
      <line x1={edge.at(-1)!.l} x2={edge.at(-1)!.r} y1={0.75} y2={0.75} stroke='var(--ink)' strokeWidth='1.5' />
      <line x1={edge[0]!.l} x2={edge[0]!.r} y1={height - 0.75} y2={height - 0.75} stroke='var(--ink)' strokeWidth='1.5' />
    </g>
  );
});

export function legStyle(mode: Mode, scale: number) {
  // 1 dot is 2 minutes on foot, so a walk can be counted.
  const dot = Math.max(3.2, 2 * scale);
  switch (mode) {
    case 'walk': return [{ stroke: 'var(--route)', strokeWidth: 5, strokeDasharray: `0.1 ${Math.max(7, dot * (dot < 5 ? 4 : 2))}`, strokeLinecap: 'round' as const }];
    case 'bike': return [{ stroke: 'var(--route)', strokeWidth: 3.5, strokeDasharray: '7 5' }];
    case 'train': return [{ stroke: 'var(--ink)', strokeWidth: 7 }, { stroke: 'var(--paper)', strokeWidth: 3.5, strokeDasharray: '9 9' }];
    case 'transit': return [{ stroke: 'var(--ink)', strokeWidth: 3.5 }];
    case 'car': return [{ stroke: 'var(--route)', strokeWidth: 8 }, { stroke: 'var(--paper)', strokeWidth: 3 }];
    case 'ferry': return [{ stroke: 'var(--water)', strokeWidth: 4, strokeDasharray: '10 6' }];
    case 'flight': return [{ stroke: 'var(--ink)', strokeWidth: 1.75 }];
  }
}

/** Room kept free on the right edge of a strip for whatever lies on that side. */
export const MARGIN = 34;

const wave = (x: number, y: number, w: number) => `M${x} ${y}q${w / 4} -4 ${w / 2} 0t${w / 2} 0`;

/** Water, hills, trees, towns, and ice, on whichever side of the road they really are. */
export const Scenery = memo(function Scenery({ thing, y, x, width, small, room }: { thing: SideThing; y: number; x: number; width: number; small?: boolean; room: number }) {
  const { side, kind } = thing;
  const edge = side < 0 ? 4 : width - 4;
  // Names sit on the right, so things on that side keep to the margin.
  const reach = small ? Math.abs(edge - x) - 13 : side < 0 ? Math.abs(edge - x) - 36 : MARGIN;
  const s = -side;
  const h = Math.min(room, small ? 50 : thing.span);
  const at = (dx: number, dy: number) => `${(edge + s * dx * reach).toFixed(1)} ${(y + dy * h).toFixed(1)}`;
  if (kind === 'water')
    return (
      <g>
        <path fill='var(--water)' d={`M${at(-0.03, -0.5)}C${at(0.3, -0.48)} ${at(0.3, -0.38)} ${at(0.5, -0.3)}S${at(0.98, -0.2)} ${at(0.86, -0.04)}S${at(0.72, 0.08)} ${at(0.8, 0.18)}S${at(0.4, 0.34)} ${at(0.32, 0.42)}S${at(0.1, 0.49)} ${at(-0.03, 0.5)}Z`} />
        {!small && side < 0 &&
          [[0.08, -0.24, 20], [0.4, -0.1, 26], [0.12, 0.22, 18]].map(([dx, dy, w]) => (
            <path key={dy} d={wave(edge + s * dx! * reach - (s < 0 ? w! : 0), y + dy! * h, w!)} fill='none' stroke='var(--water-light)' strokeWidth='1.5' />
          ))}
      </g>
    );
  if (kind === 'river')
    return <path d={riverPath(edge, s, small ? 11 : side < 0 ? 52 : MARGIN - 10, y, small ? 46 : thing.span)} fill='none' stroke='var(--water)' strokeWidth={small ? 4.5 : side < 0 ? 9 : 7} strokeLinejoin='round' />;
  const spots: [number, number, number][] = small || side > 0
    ? [[0.5, 0, 0.85]]
    : [[0.3, 0.1, 1], [0.62, 0.02, 1.25], [0.34, -0.14, 0.85], [0.78, 0.17, 0.75]];
  return (
    <g fill='none' stroke='var(--ink)' strokeWidth={small ? 1 : 1.4} strokeLinejoin='round'>
      {spots.map(([dx, dy, k]) => {
        const [cx, cy] = [edge + s * dx * reach, y + dy * h];
        const q = k * (small ? 11 : side > 0 ? 15 : 18);
        if (kind === 'hills')
          return (
            <g key={dy}>
              <path fill='var(--paper)' d={`M${cx - q} ${cy + q * 0.5}Q${cx - q * 0.4} ${cy - q * 0.9} ${cx} ${cy - q * 0.8}T${cx + q} ${cy + q * 0.5}`} />
              <path d={`M${cx + q * 0.15} ${cy - q * 0.55}l${q * 0.2} ${q * 0.7}M${cx + q * 0.4} ${cy - q * 0.3}l${q * 0.15} ${q * 0.55}M${cx + q * 0.62} ${cy - q * 0.02}l${q * 0.1} ${q * 0.35}`} />
            </g>
          );
        if (kind === 'ice')
          return (
            <path key={dy} fill='var(--paper)' stroke='var(--water)' strokeWidth='1.6'
              d={`M${cx - q} ${cy + q * 0.45}L${cx - q * 0.55} ${cy - q * 0.4}L${cx - q * 0.1} ${cy - q * 0.05}L${cx + q * 0.3} ${cy - q * 0.8}L${cx + q} ${cy + q * 0.45}ZM${cx - q * 0.3} ${cy + q * 0.45}L${cx - q * 0.1} ${cy - q * 0.05}M${cx + q * 0.35} ${cy + q * 0.45}L${cx + q * 0.3} ${cy - q * 0.8}`} />
          );
        if (kind === 'woods')
          return (
            <path key={dy} fill='var(--woods)' d={`M${cx} ${cy + q * 0.75}V${cy + q * 0.3}M${cx} ${cy + q * 0.35}a${q * 0.5} ${q * 0.55} 0 1 1 0.1 0`} />
          );
        return (
          <path key={dy} fill='var(--town)' d={`M${cx - q * 0.7} ${cy + q * 0.5}v${-q * 0.6}l${q * 0.4} ${-q * 0.4}l${q * 0.4} ${q * 0.4}v${-q * 0.5}h${q * 0.7}v${q * 1.1}z`} />
        );
      })}
    </g>
  );
});

/** Redrawn on every leg, because the strip turns and north does not. */
export const North = memo(function North({ x, y, angle }: { x: number; y: number; angle: number }) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(0)})`}>
      <line y1='11' y2='-7' stroke='var(--ink)' strokeWidth='1.4' />
      <path d='M0 -13L4 -5H-4Z' fill='var(--ink)' />
      <line x1='-5' x2='5' y1='3' y2='3' stroke='var(--ink)' strokeWidth='1.4' />
    </g>
  );
});

/** Comes in from the edge of the paper, keeps the road company, and leaves again. */
function riverPath(edge: number, s: number, reach: number, y: number, span: number): string {
  const n = Math.max(3, Math.round(span / 46));
  const pts = Array.from({ length: n + 1 }, (_, i): [number, number] => [
    edge + s * reach * (i === 0 || i === n ? -0.02 : i % 2 ? 0.98 : 0.62), y + span / 2 - (span * i) / n
  ]);
  let d = `M${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)}`;
  for (let i = 1; i <= n; i++) {
    const [[x1, y1], [x2, y2]] = [pts[i - 1]!, pts[i]!];
    const mid = (y2 - y1) / 2;
    d += `C${(i === 1 ? x1 + s * reach * 0.6 : x1).toFixed(1)} ${(i === 1 ? y1 : y1 + mid).toFixed(1)} ${(i === n ? x2 + s * reach * 0.6 : x2).toFixed(1)} ${(i === n ? y2 : y2 - mid).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  return d;
}
