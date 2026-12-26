import { signOut } from '~/lib/auth-client';
import { adoptTrip } from '~/server/functions';
import { vault } from './keep';
import { adoptAll } from './vault';

/** Moves this browser's trips into the account that is signed in now. */
export const carryOver = () => adoptAll(vault(), (data) => adoptTrip({ data }));

/** Signs out and takes the account's trips off this device. Browser-only trips stay. */
export async function leaveAccount() {
  await signOut();
  const v = vault();
  for (const k of v.all()) if (k.kind === 'account') v.remove(k.doc.trip.id);
}
