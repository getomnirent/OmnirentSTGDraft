import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { env } from '@/lib/env';
import { createMockClient, isMockMode } from '@/lib/dev/mock-client';

type CookieToSet = { name: string; value: string; options: CookieOptions };
type ServerClient = SupabaseClient<any, any, any>;

// RLS-enforcing client bound to the signed-in user's session. Use for all tenant-facing
// reads/writes so org-scoping policies apply.
export function createClient(): ServerClient {
  // dev-only seed data, no Supabase (cast to the real client type so callers stay typed)
  if (isMockMode()) return createMockClient() as ServerClient;

  const cookieStore = cookies();
  return createServerClient(env.supabaseUrl(), env.supabaseAnonKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component — middleware refreshes the session instead.
        }
      },
    },
  });
}
