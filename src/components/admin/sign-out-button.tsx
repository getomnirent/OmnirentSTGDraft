'use client';

import { LogOut } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from '@/i18n/routing';

// Sign-out for the Ops Console sidebar. Clears the Supabase session client-side, then routes
// to login via the locale-aware router (so /en or /ar prefix is preserved).
export function SignOutButton() {
  const router = useRouter();
  async function onClick() {
    await createClient().auth.signOut();
    router.push('/auth/login');
    router.refresh();
  }
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm opacity-80 hover:bg-white/10 hover:opacity-100"
    >
      <LogOut className="h-4 w-4" />
      Sign out
    </button>
  );
}
