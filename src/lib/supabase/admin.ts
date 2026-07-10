import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { createMockClient, isMockMode } from '@/lib/dev/mock-client';

// Service-role client. Bypasses RLS (§3.6) — use ONLY server-side for:
//   - Admin Console operations (Module 6)
//   - workers (ARI drain, revisions poll)
//   - webhook handlers
// Never import this into a client component or a tenant-facing request path.
type AdminClient = SupabaseClient<any, any, any>;

export function createAdminClient(): AdminClient {
  // dev-only seed data, no Supabase (cast to the real client type so callers stay typed)
  if (isMockMode()) return createMockClient() as AdminClient;
  return createSupabaseClient(env.supabaseUrl(), env.supabaseServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
