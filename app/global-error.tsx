'use client';
import './globals.css';
import { PageError } from '@/components/PageError';

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body><title>PlanAscend</title><PageError error={error} /></body>
    </html>
  );
}
