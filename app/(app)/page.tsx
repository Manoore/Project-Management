'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AllMyTasks } from '@/components/AllMyTasks';
import { MyCalendar } from '@/components/MyCalendar';
import { MyWork } from '@/components/MyWork';

function MyTasks() {
  const view = useSearchParams().get('view');
  return view === 'all' ? <AllMyTasks /> : view === 'calendar' ? <MyCalendar /> : <MyWork />;
}

export default function Home() {
  return <Suspense><MyTasks /></Suspense>;
}
