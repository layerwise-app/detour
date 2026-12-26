import { createFileRoute } from '@tanstack/react-router';
import { People } from '~/components/app/People';

export const Route = createFileRoute('/t/$tripId/people')({ ssr: false, component: People });
