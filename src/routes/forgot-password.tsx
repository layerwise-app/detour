import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { readError } from '~/client/errors';
import { Field } from '~/components/app/ui';
import { Sheet } from '~/components/site/Sheet';
import { SHEET } from '~/components/site/sheet-photos';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import type { CodeState } from '~/server/account';
import { sendCode } from '~/server/functions';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/forgot-password')({
  head: () => seo({ title: 'New password', noindex: true }),
  component: Forgot
});

const SAID: Partial<Record<CodeState, string>> = {
  sent: 'If that address has an account, a 6-digit code is on its way. It works for 10 minutes. No email after 2 minutes? Check the spelling and ask again.',
  wait: 'A code was asked for less than a minute ago. Use that one, or wait a moment and ask again.',
  limit: 'Today\'s 60 emails are used up, so no code can go out. Try again tomorrow.'
};

function Forgot() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<CodeState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // The field keeps its own text, so nothing typed before the page is ready gets lost.
  const ask = async (typed: string) => {
    setEmail(typed);
    setBusy(true);
    setError('');
    try { setState((await sendCode({ data: { type: 'reset', email: typed } })).state); } catch (e) { setError(readError(e).text); }
    setBusy(false);
  };
  const reset = async (f: FormData) => {
    setBusy(true);
    setError('');
    const { error: no } = await authClient.emailOtp.resetPassword({ email: email.trim(), otp: String(f.get('code')).trim(), password: String(f.get('password')) });
    setBusy(false);
    if (no) return setError(no.code === 'TOO_MANY_ATTEMPTS' ? 'Too many tries with that code. Ask for a new one.' : /PASSWORD/.test(no.code ?? '') ? 'Use 8 to 128 characters.' : 'That code is wrong or too old.');
    track('password_reset_completed');
    setDone(true);
  };
  if (done)
    return (
      <Sheet title='New password saved' photo={SHEET.forgot}>
        <p>Every other device was signed out.</p>
        <p><Link to='/sign-in' className='btn btn-go'>Sign in</Link></p>
      </Sheet>
    );
  return (
    <Sheet title='New password' photo={SHEET.forgot}>
      <form method='post' className='form' onSubmit={(e) => { e.preventDefault(); void ask(String(new FormData(e.currentTarget).get('email'))); }}>
        <Field label='Your email' error={state === 'sent' || state === 'wait' ? undefined : error}>{(id, more) => <input id={id} aria-describedby={more} name='email' type='email' className='input' autoComplete='email' required onChange={() => { setState(null); setError(''); }} />}</Field>
        <button type='submit' className={state ? 'btn' : 'btn btn-go'} disabled={busy}>{state ? 'Send another code' : 'Send me a code'}</button>
        {state && <p role='status'>{SAID[state] ?? 'The code did not go out. Try again.'}</p>}
      </form>
      {(state === 'sent' || state === 'wait') && (
        <form method='post' className='form after' onSubmit={(e) => { e.preventDefault(); void reset(new FormData(e.currentTarget)); }}>
          <Field label='Code from the email'>{(id) => <input id={id} name='code' className='input code-input' inputMode='numeric' autoComplete='one-time-code' pattern='\s*[0-9]{6}\s*' maxLength={8} required />}</Field>
          <Field label='New password' hint='At least 8 characters'>{(id, more) => <input id={id} aria-describedby={more} name='password' type='password' className='input' autoComplete='new-password' required minLength={8} maxLength={128} />}</Field>
          {error && <p className='error' role='alert'>{error}</p>}
          <button type='submit' className='btn btn-go' disabled={busy}>Save the new password</button>
        </form>
      )}
      <p className='after'><Link to='/sign-in' className='text-btn'>Back to signing in</Link></p>
    </Sheet>
  );
}
