import { FeatureGate } from '@/components/FeatureGate';
import { DashboardIndex } from '@/components/dashboard/DashboardIndex';

export default async function DashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FeatureGate feature="dashboards"><DashboardIndex selected={Number(id)} /></FeatureGate>;
}
