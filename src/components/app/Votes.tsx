import { useTrip } from '~/client/use-trip';
import { StarShape } from '~/components/ribbon/Ribbon';
import { Tally } from '~/components/trip/Tally';
import { starredBy } from '~/lib/trip/ops';
import { nameOf } from './words';

/** Yes, no, and the 1 star. */
export function Votes({ id, name }: { id: string; name: string }) {
  const { doc, me, act } = useTrip();
  const mine = doc.votes.find((v) => v.targetId === id && v.travelerId === me)?.value ?? 0;
  const star = doc.stars.find((s) => s.travelerId === me)?.targetId;
  const others = starredBy(doc, id, me);
  const elsewhere = star && star !== id ? [...doc.stops, ...doc.ideas].find((p) => p.id === star)?.name : null;
  const vote = (value: 1 | -1) => act({ t: 'vote', targetId: id, value: mine === value ? 0 : value });
  return (
    <div className='votes'>
      <div className='votes-row'>
        <button type='button' className='vote' data-on={mine === 1 ? 'yes' : undefined} aria-pressed={mine === 1} aria-label={`Yes to ${name}`} onClick={() => vote(1)}>Yes</button>
        <button type='button' className='vote' data-on={mine === -1 ? 'no' : undefined} aria-pressed={mine === -1} aria-label={`No to ${name}`} onClick={() => vote(-1)}>No</button>
        <button
          type='button' className='vote vote-star' data-on={star === id ? 'star' : undefined} aria-pressed={star === id}
          aria-label={star === id ? `Take your star off ${name}` : `Put your star on ${name}`}
          title={elsewhere ? `Moves your star from ${elsewhere}` : undefined} onClick={() => act({ t: 'star', targetId: star === id ? null : id })}
        ><StarShape /> {star === id ? 'Your star' : elsewhere ? 'Move my star' : 'My star'}</button>
      </div>
      <Tally doc={doc} id={id} />
      {others.length > 0 && <p className='starred-by'><StarShape /> {others.map((o) => nameOf(doc, o)).join(' and ')} will not give this up.</p>}
    </div>
  );
}
