import { createFileRoute } from '@tanstack/react-router';
import { Photos } from '~/components/app/Photos';

export const Route = createFileRoute('/t/$tripId/photos')({ ssr: false, component: Photos });
