import type { TripDoc } from '~/lib/trip/types';

export function tally(doc: TripDoc, id: string) {
  const names = (value: number) =>
    doc.votes.filter((v) => v.targetId === id && v.value === value).map((v) => doc.travelers.find((t) => t.id === v.travelerId)?.name ?? 'Someone');
  return { yes: names(1), no: names(-1) };
}

/** Votes the way people keep score on the edge of a map: strokes, for and against. */
export function Tally({ doc, id }: { doc: TripDoc; id: string }) {
  const { yes, no } = tally(doc, id);
  if (!yes.length && !no.length) return <span className='tally'>No votes yet</span>;
  return (
    <span className='tally'>
      <span className='tally-side'><Strokes n={yes.length} kind='yes' /> {yes.length} yes{yes.length ? <span className='tally-names'> {yes.join(', ')}</span> : null}</span>
      <span className='tally-side'><Strokes n={no.length} kind='no' /> {no.length} no{no.length ? <span className='tally-names'> {no.join(', ')}</span> : null}</span>
    </span>
  );
}

function Strokes({ n, kind }: { n: number; kind: 'yes' | 'no' }) {
  if (!n) return null;
  return (
    <svg width={n * 6 + 2} height='15' aria-hidden='true'>
      {Array.from({ length: n }, (_, i) => <line key={i} x1={i * 6 + 3} x2={i * 6 + (kind === 'yes' ? 4 : 2)} y1='1' y2='14' stroke={kind === 'yes' ? 'var(--water)' : 'var(--route)'} strokeWidth='2.6' />)}
    </svg>
  );
}
