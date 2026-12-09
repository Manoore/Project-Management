import { FeatureGate } from '@/components/FeatureGate';
import { ReportView } from '@/components/ReportView';

export default function ReportPage() {
  return <FeatureGate feature="report"><ReportView /></FeatureGate>;
}
