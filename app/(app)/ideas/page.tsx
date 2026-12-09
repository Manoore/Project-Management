import { FeatureGate } from '@/components/FeatureGate';
import { IdeasView } from '@/components/IdeasView';

export default function IdeasPage() {
  return <FeatureGate feature="ideas"><IdeasView /></FeatureGate>;
}
