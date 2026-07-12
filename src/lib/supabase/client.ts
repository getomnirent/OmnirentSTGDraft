import { createBrowserClient } from '@supabase/ssr';

// Browser client for auth flows (login, set-password). RLS applies to everything it reads.
//
// IMPORTANT: NEXT_PUBLIC_* vars must be referenced as STATIC literals
// (process.env.NEXT_PUBLIC_SUPABASE_URL), not via a dynamic lookup like process.env[name].
// Next.js inlines them into the client bundle only when it can see the literal key at build
// time — a computed index (as in lib/env.ts `required()`) is NOT inlined and reads as
// undefined in the browser. So we read them directly here rather than through the env helper.
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY. ' +
        'Set them in .env.local and restart the dev server (NEXT_PUBLIC_* vars are baked in at startup).',
    );
  }
  return createBrowserClient(url, anonKey);
}
