import { FeatureGate } from '@/components/FeatureGate';
import { TeamsView } from '@/components/TeamsView';

export default function TeamsPage() {
  return <FeatureGate feature="teams"><TeamsView /></FeatureGate>;
}
