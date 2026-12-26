import { createFileRoute } from '@tanstack/react-router';
import { Packing } from '~/components/app/Packing';

export const Route = createFileRoute('/t/$tripId/packing')({ ssr: false, component: Packing });
