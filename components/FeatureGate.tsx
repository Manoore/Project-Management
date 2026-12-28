'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FEATURES, hasFeature, type Feature } from '@/lib/features';
import { useApp } from './Shell';

/** Shows a page only to people whose role includes the feature. */
export function FeatureGate({ feature, children }: { feature: Feature; children: ReactNode }) {
  const { user } = useApp();
  if (hasFeature(user, feature)) return <>{children}</>;
  const name = FEATURES.find((f) => f.id === feature)?.name ?? 'This page';
  if (user.off?.includes(feature)) return (
    <div className="page-pad">
      <h1>{name}</h1>
      <p className="muted">{name} is turned off for now.{user.role === 'admin' ? ' Turn it back on in Admin → Roles → Pages for everyone.' : ''}</p>
      <p><Link href="/">Go to My tasks</Link></p>
    </div>
  );
  return (
    <div className="page-pad">
      <h1>{name}</h1>
      <p className="muted">Your role{user.role_name ? ` (${user.role_name})` : ''} doesn&apos;t include {name}. Ask an admin if you need it.</p>
      <p><Link href="/">Go to My tasks</Link></p>
    </div>
  );
}
