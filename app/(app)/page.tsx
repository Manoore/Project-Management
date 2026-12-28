'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AllMyTasks } from '@/components/AllMyTasks';
import { MyWork } from '@/components/MyWork';

function MyTasks() {
  return useSearchParams().get('view') === 'all' ? <AllMyTasks /> : <MyWork />;
}

export default function Home() {
  return <Suspense><MyTasks /></Suspense>;
}
