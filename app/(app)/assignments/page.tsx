import { FeatureGate } from '@/components/FeatureGate';
import { AssignmentsView } from '@/components/AssignmentsView';

export default function AssignmentsPage() {
  return <FeatureGate feature="teams"><AssignmentsView /></FeatureGate>;
}
