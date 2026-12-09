import { FeatureGate } from '@/components/FeatureGate';
import { HandoffsView } from '@/components/HandoffsView';

export default function HandoffsPage() {
  return <FeatureGate feature="handoffs"><HandoffsView /></FeatureGate>;
}
