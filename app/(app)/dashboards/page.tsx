import { FeatureGate } from '@/components/FeatureGate';
import { DashboardIndex } from '@/components/dashboard/DashboardIndex';

export default function Dashboards() {
  return <FeatureGate feature="dashboards"><DashboardIndex /></FeatureGate>;
}
