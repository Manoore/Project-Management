import { DashboardView } from '@/components/dashboard/DashboardView';

export default async function DashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DashboardView key={id} id={Number(id)} />;
}
