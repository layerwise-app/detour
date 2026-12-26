import { createFileRoute } from '@tanstack/react-router';
import { Print } from '~/components/app/Print';

export const Route = createFileRoute('/t/$tripId/print')({ ssr: false, component: Print });
