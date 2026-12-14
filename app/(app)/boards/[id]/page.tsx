'use client';
import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { BoardView } from '@/components/board/BoardView';

export default function BoardPage() {
  const { id } = useParams<{ id: string }>();
  return <Suspense><BoardView key={id} id={Number(id)} /></Suspense>;
}
