import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { safeNext } from '~/client/next';
import { readError } from '~/client/errors';
import { Field } from '~/components/app/ui';
import { Sheet } from '~/components/site/Sheet';
import { SHEET } from '~/components/site/sheet-photos';
import { authClient, useSession } from '~/lib/auth-client';
import type { CodeState } from '~/server/account';
import { sendCode } from '~/server/functions';
import { seo } from '~/utils/seo';

const STATES = ['sent', 'wait', 'limit', 'failed', 'confirmed'];
export const Route = createFileRoute('/confirm')({
  validateSearch: (s: Record<string, unknown>): { next?: string; state?: CodeState } => ({
    ...(safeNext(s.next) ? { next: safeNext(s.next) } : {}), ...(STATES.includes(String(s.state)) ? { state: s.state as CodeState } : {})
  }),
  head: () => seo({ title: 'Confirm your address', noindex: true }),
  component: Confirm
});

export const CODE_WORDS: Record<CodeState, string> = {
  sent: 'We sent a 6-digit code. It works for 10 minutes.',
  wait: 'A code went out less than a minute ago. Give it a moment, then ask again.',
  limit: 'Today\'s 60 emails are used up. Your account works anyway; ask for a code tomorrow.',
  failed: 'The email did not go out. Your account works anyway; ask for another code.',
  confirmed: 'This address is already confirmed.'
};

function Confirm() {
  const { next, state: first } = Route.useSearch();
  const navigate = useNavigate();
  const { data: session, isPending, refetch } = useSession();
  const [state, setState] = useState<CodeState | null>(first ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const go = () => navigate({ to: next ?? '/dashboard', replace: true });
  const again = async () => {
    setBusy(true);
    setError('');
    try { setState((await sendCode({ data: { type: 'confirm' } })).state); } catch (e) { setError(readError(e).text); }
    setBusy(false);
  };
  const check = async (code: string) => {
    if (!session) return;
    setBusy(true);
    setError('');
    const { error: no } = await authClient.emailOtp.verifyEmail({ email: session.user.email, otp: code.trim() });
    setBusy(false);
    if (no) return setError(no.code === 'TOO_MANY_ATTEMPTS' ? 'Too many tries with that code. Ask for a new one.' : 'That code is wrong or too old.');
    refetch();
    toast('Your address is confirmed.');
    await go();
  };
  const done = session?.user.emailVerified;
  return (
    <Sheet title={done ? 'Address confirmed' : 'Confirm your address'} photo={SHEET.confirm}>
      {isPending ? <p role='status'>One moment…</p> : !session ? (
        <p><Link to='/sign-in' search={{ next: '/confirm' }} className='btn btn-go'>Sign in first</Link></p>
      ) : done ? <p><button type='button' className='btn btn-go' onClick={() => void go()}>Go on</button></p> : (
        <>
          <p role='status'>{state ? CODE_WORDS[state] : 'Ask for a code to confirm this address.'} It goes to <strong>{session.user.email}</strong>.</p>
          <form method='post' className='form' onSubmit={(e) => { e.preventDefault(); void check(String(new FormData(e.currentTarget).get('code'))); }}>
            <Field label='Code from the email' error={error}>{(id, more) => <input id={id} aria-describedby={more} name='code' className='input code-input' inputMode='numeric' autoComplete='one-time-code' pattern='\s*[0-9]{6}\s*' maxLength={8} required />}</Field>
            <div className='row'><button type='submit' className='btn btn-go' disabled={busy}>Confirm</button><button type='button' className='btn' disabled={busy} onClick={() => void again()}>{state ? 'Send another' : 'Send a code'}</button></div>
          </form>
          <p className='after'>Everything works without this, except sending invitations by email. <button type='button' className='text-btn' onClick={() => void go()}>Do it later</button></p>
        </>
      )}
    </Sheet>
  );
}
