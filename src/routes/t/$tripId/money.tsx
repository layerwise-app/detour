import { createFileRoute } from '@tanstack/react-router';
import { Money } from '~/components/app/Money';

export const Route = createFileRoute('/t/$tripId/money')({ ssr: false, component: Money });
