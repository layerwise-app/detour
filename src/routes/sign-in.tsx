import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { carryOver } from '~/client/account';
import { safeNext } from '~/client/next';
import { readError } from '~/client/errors';
import { Field } from '~/components/app/ui';
import { Sheet } from '~/components/site/Sheet';
import { SHEET } from '~/components/site/sheet-photos';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/sign-in')({
  validateSearch: (s: Record<string, unknown>): { next?: string } => (safeNext(s.next) ? { next: safeNext(s.next) } : {}),
  head: () => seo({ title: 'Sign in', noindex: true }),
  component: SignIn
});

function SignIn() {
  const { next } = Route.useSearch();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (f: FormData) => {
    setBusy(true);
    setError('');
    try {
      const { error: no } = await authClient.signIn.email({ email: String(f.get('email')).trim(), password: String(f.get('password')) });
      if (no) return setError(no.status === 401 ? 'That email and password do not match an account.' : no.status === 429 ? 'Too many tries. Wait a minute.' : no.message ?? 'That did not work. Try again.');
      track('login_completed', { method: 'password' });
      const { saved, failed } = await carryOver();
      if (failed.length) toast.error(`${failed.map((x) => x.name).join(', ')} could not move to your account yet. Still in this browser.`);
      else if (saved.length) toast(`${saved.length === 1 ? 'A trip' : `${saved.length} trips`} from this browser moved to your account.`);
      await navigate({ to: next ?? '/dashboard', replace: true });
    } catch (e) {
      setError(readError(e).text);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet title='Sign in' photo={SHEET.signIn}>
      <form method='post' className='form' onSubmit={(e) => { e.preventDefault(); void submit(new FormData(e.currentTarget)); }}>
        <Field label='Email'>{(id) => <input id={id} name='email' type='email' className='input' autoComplete='email' required />}</Field>
        <Field label='Password'>{(id) => <input id={id} name='password' type='password' className='input' autoComplete='current-password' required />}</Field>
        {error && <p className='error' role='alert'>{error}</p>}
        <button type='submit' className='btn btn-go' disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className='after'><Link to='/forgot-password' className='text-btn'>Forgot your password?</Link></p>
      <p>New here? <Link to='/sign-up' search={{ next }} className='text-btn'>Make an account</Link>. Planning works without one.</p>
    </Sheet>
  );
}
