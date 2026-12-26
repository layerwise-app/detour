import { createFileRoute } from '@tanstack/react-router';
import { Today } from '~/components/app/Today';

export const Route = createFileRoute('/t/$tripId/today')({ ssr: false, component: Today });
