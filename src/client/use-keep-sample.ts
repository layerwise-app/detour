import { useRef } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import type { TripDoc } from '~/lib/trip/types';
import { getWholeSample } from '~/server/functions';
import { freshCopy, keepLocal, withPrivateParts } from './keep';

/** Turns the visitor's version of a sample into a trip of their own and opens it. */
export function useKeepSample(slug: string) {
  const navigate = useNavigate();
  const busy = useRef(false);
  return async (mine: TripDoc) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const whole = await getWholeSample({ data: { slug } });
      if (!whole) throw new Error('No such sample');
      const copy = freshCopy(withPrivateParts(mine, whole));
      const id = keepLocal(copy, copy.travelers.find((t) => t.role === 'planner')!.id);
      if (id) await navigate({ to: '/t/$tripId', params: { tripId: id } });
      else toast('This browser is not saving, so the trip cannot be kept here.');
    } catch {
      toast('The trip could not be copied. Check the connection and try again.');
    } finally {
      busy.current = false;
    }
  };
}
