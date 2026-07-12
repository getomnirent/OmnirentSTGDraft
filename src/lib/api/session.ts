import { createClient } from '@/lib/supabase/server';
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

  const { data: profile } = await supabase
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
