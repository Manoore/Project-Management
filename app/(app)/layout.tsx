import { Shell } from '@/components/Shell';

// The shell is the same for everyone and is served straight from the edge, so a sidebar click
// never waits on the server. Shell signs people in through /api/me and sends them to /signin when needed.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  if (!process.env.DATABASE_URL) {
    return <div className="center-screen"><div className="auth-card"><h1>Almost there</h1><p>Set <code>DATABASE_URL</code> to a PostgreSQL database and restart the app.</p></div></div>;
  }
  return <Shell>{children}</Shell>;
}
