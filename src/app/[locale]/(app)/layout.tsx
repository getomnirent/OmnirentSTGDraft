import { redirect } from 'next/navigation';
import { getSession } from '@/lib/api/session';
import { AppNav } from '@/components/app-nav';

// Authenticated shell. Unauthenticated users are bounced to the login page.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/auth/login');

  return (
    <div className="min-h-screen">
      <AppNav isAdmin={session.isAdmin} />
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
