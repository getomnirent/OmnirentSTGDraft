import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isMockMode } from '@/lib/dev/mock-client';

export interface Session {
  userId: string;
  orgId: string | null;
  role: 'owner' | 'team_member';
  isAdmin: boolean;
}

// Resolve the signed-in user + org from the RLS-bound client. Returns null when
// unauthenticated. API routes use this to scope writes and to gate admin routes.
export async function getSession(): Promise<Session | null> {
  // Dev-only bypass: a signed-in owner+admin so you can browse without auth.
  // Set DEV_FORCE_LOGOUT=1 to simulate a logged-out visitor in mock mode (so you can see the
  // public signup/sign-in landing) without wiring up real Supabase auth.
  if (isMockMode()) {
    if (process.env.DEV_FORCE_LOGOUT === '1') return null;
    return { userId: 'dev-user', orgId: 'dev-org', role: 'owner', isAdmin: true };
  }
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  // Read the caller's OWN profile with the service-role client (bypasses RLS). This is the
  // intended founder/admin path (0002_rls.sql): the org-scoped `profile_read` policy can't
  // return a row for an admin whose org_id is null, and even for normal owners it depends on
  // auth_org_id() which reads the profile first. We scope strictly to the verified auth.uid(),
  // so this only ever exposes the signed-in user's single row.
  const { data: profile } = await createAdminClient()
    .from('profiles')
    .select('org_id, role, is_admin')
    .eq('id', user.id)
    .single();

  return {
    userId: user.id,
    orgId: profile?.org_id ?? null,
    role: (profile?.role as Session['role']) ?? 'owner',
    isAdmin: profile?.is_admin ?? false,
  };
}

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new Response('Unauthorized', { status: 401 });
  return s;
}

export async function requireAdmin(): Promise<Session> {
  const s = await requireSession();
  if (!s.isAdmin) throw new Response('Forbidden', { status: 403 });
  return s;
}
