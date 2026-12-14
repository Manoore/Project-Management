'use client';
import { useParams } from 'next/navigation';
import { FeatureGate } from '@/components/FeatureGate';
import { DashboardIndex } from '@/components/dashboard/DashboardIndex';

export default function DashboardPage() {
  const { id } = useParams<{ id: string }>();
  return <FeatureGate feature="dashboards"><DashboardIndex selected={Number(id)} /></FeatureGate>;
}
