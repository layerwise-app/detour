import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { Planner } from '~/components/app/Planner';
import { isDate } from '~/lib/trip/time';

export const Route = createFileRoute('/t/$tripId/')({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { day?: string } => (typeof s.day === 'string' && isDate(s.day) ? { day: s.day } : {}),
  component: PlanPage
});

function PlanPage() {
  const { day } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return <Planner date={day} onDate={(date) => void navigate({ search: { day: date }, replace: true, resetScroll: false })} />;
}
