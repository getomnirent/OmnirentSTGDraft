import { createBrowserClient } from '@supabase/ssr';
import { env } from '@/lib/env';

// Browser client for auth flows (login, set-password). RLS applies to everything it reads.
export function createClient() {
  return createBrowserClient(env.supabaseUrl(), env.supabaseAnonKey());
}
