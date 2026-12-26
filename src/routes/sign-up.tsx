import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { carryOver } from '~/client/account';
import { safeNext } from '~/client/next';
import { readError } from '~/client/errors';
import { Field } from '~/components/app/ui';
import { Sheet } from '~/components/site/Sheet';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { sendCode } from '~/server/functions';
import { SHEET } from '~/components/site/sheet-photos';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/sign-up')({
  validateSearch: (s: Record<string, unknown>): { next?: string } => (safeNext(s.next) ? { next: safeNext(s.next) } : {}),
  head: () => seo({ title: 'Make an account', noindex: true }),
  component: SignUp
});

function SignUp() {
  const { next } = Route.useSearch();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (f: FormData) => {
    setBusy(true);
    setError('');
    const text = (k: string) => String(f.get(k) ?? '');
    try {
      const { error: no } = await authClient.signUp.email({ name: text('name').trim(), email: text('email').trim(), password: text('password') });
      if (no) {
        setError(no.code?.startsWith('USER_ALREADY_EXISTS') ? 'That address already has an account. Sign in instead.' : no.status === 429 ? 'Too many tries. Wait a minute.' : no.message ?? 'That did not work. Try again.');
        return;
      }
      track('signup_completed', { method: 'password' });
      // The account exists now. Nothing below may take that away.
      const { saved, failed } = await carryOver();
      if (failed.length) toast.error(`${failed.map((x) => x.name).join(', ')} could not move to your account yet. ${failed.length === 1 ? 'It is' : 'They are'} still in this browser.`);
      else if (saved.length) toast(`${saved.length === 1 ? 'Your trip is' : `Your ${saved.length} trips are`} saved in your account now.`);
      const { state } = await sendCode({ data: { type: 'confirm' } }).catch(() => ({ state: 'failed' as const }));
      await navigate({ to: '/confirm', search: { next, state }, replace: true });
    } catch (e) {
      setError(readError(e).text);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet title='Make an account' photo={SHEET.signUp}>
      <p>An account saves your trips and lets you share them. Trips already in this browser move over with you.</p>
      <form method='post' className='form' onSubmit={(e) => { e.preventDefault(); void submit(new FormData(e.currentTarget)); }}>
        <Field label='Your name'>{(id) => <input id={id} name='name' className='input' autoComplete='name' required maxLength={60} />}</Field>
        <Field label='Email'>{(id) => <input id={id} name='email' type='email' className='input' autoComplete='email' required />}</Field>
        <Field label='Password' hint='At least 8 characters'>{(id, more) => <input id={id} aria-describedby={more} name='password' type='password' className='input' autoComplete='new-password' required minLength={8} maxLength={128} />}</Field>
        {error && <p className='error' role='alert'>{error}</p>}
        <button type='submit' className='btn btn-go' disabled={busy}>{busy ? 'Making it…' : 'Make the account'}</button>
      </form>
      <p className='after'>Have one already? <Link to='/sign-in' search={{ next }} className='text-btn'>Sign in</Link></p>
    </Sheet>
  );
}
