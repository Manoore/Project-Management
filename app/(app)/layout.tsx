import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { Shell } from '@/components/Shell';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!process.env.DATABASE_URL) {
    return <div className="center-screen"><div className="auth-card"><h1>Almost there</h1><p>Set <code>DATABASE_URL</code> to a PostgreSQL database and restart the app.</p></div></div>;
  }
  const user = await currentUser();
  if (!user) redirect('/signin');
  return <Shell>{children}</Shell>;
}
