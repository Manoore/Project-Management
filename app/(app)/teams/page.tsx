import { FeatureGate } from '@/components/FeatureGate';
import { TeamsView } from '@/components/TeamsView';
import { AssignmentsView } from '@/components/AssignmentsView';

export default async function TeamsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  return <FeatureGate feature="teams">{view === 'tasks' ? <AssignmentsView /> : <TeamsView />}</FeatureGate>;
}
