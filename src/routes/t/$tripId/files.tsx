import { createFileRoute } from '@tanstack/react-router';
import { Files } from '~/components/app/Files';

export const Route = createFileRoute('/t/$tripId/files')({ ssr: false, component: Files });
