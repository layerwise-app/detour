import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { readError } from '~/client/errors';
import { SiteHeader } from '~/components/site/Frame';
import { LostRoad } from './NotFound';

export function DefaultCatchBoundary({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const { text } = readError(error);
  return (
    <>
      <SiteHeader />
      <main className='lost'>
        <LostRoad />
        <h1>The road washed out</h1>
        <p>{text}</p>
        <p className='row'>
          <button type='button' className='btn btn-go' onClick={() => { reset(); void router.invalidate(); }}>Try again</button>
          <a className='btn' href='/'>Go home</a>
        </p>
      </main>
    </>
  );
}
