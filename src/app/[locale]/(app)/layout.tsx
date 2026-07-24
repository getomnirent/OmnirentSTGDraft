import { redirect } from 'next/navigation';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';
import { AppNav } from '@/components/app-nav';

// Authenticated shell: left sidebar + content area, matching the design mockups.
// Unauthenticated visitors land on the public "Request access" (signup) page — the product
// front door for onboarding new clients. Existing clients follow the "Sign in" link from there.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/auth/signup');
  // Role-based landing: founders/admins belong in the separate Ops Console, not the client app.
  if (session.isAdmin) redirect('/admin');

  const { data: profile } = await createClient()
    .from('profiles')
    .select('full_name')
    .maybeSingle();

  return (
    <div className="flex min-h-screen">
      <AppNav userLabel={profile?.full_name ?? undefined} />
      <main className="flex-1 overflow-x-hidden">
        <div className="mx-auto max-w-5xl px-6 py-8">{children}</div>
      </main>
    </div>
  );
}
