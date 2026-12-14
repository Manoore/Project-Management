'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { FeatureGate } from '@/components/FeatureGate';
import { TeamsView } from '@/components/TeamsView';
import { AssignmentsView } from '@/components/AssignmentsView';

function Teams() {
  const view = useSearchParams().get('view');
  return <FeatureGate feature="teams">{view === 'tasks' ? <AssignmentsView /> : <TeamsView />}</FeatureGate>;
}

export default function TeamsPage() {
  return <Suspense><Teams /></Suspense>;
}
