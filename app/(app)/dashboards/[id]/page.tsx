import { DashboardIndex } from '@/components/dashboard/DashboardIndex';

export default async function DashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DashboardIndex selected={Number(id)} />;
}
