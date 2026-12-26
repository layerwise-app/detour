import { createFileRoute } from '@tanstack/react-router';
import { Bookings } from '~/components/app/Bookings';

export const Route = createFileRoute('/t/$tripId/bookings')({ ssr: false, component: Bookings });
