import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

// Sign out: clear the Supabase session cookie and return to the login page. POST-only so it
// can't be triggered by a stray navigation/prefetch.
export async function POST(req: NextRequest) {
  const supabase = createClient();
  await supabase.auth.signOut();

  const url = new URL(req.url);
  // Preserve the active locale prefix (/en, /ar) when bouncing back to login.
  const localeMatch = url.pathname.match(/^\/([a-z]{2})\//);
  const locale = localeMatch ? `/${localeMatch[1]}` : '';
  return NextResponse.redirect(new URL(`${locale}/auth/login`, url.origin), { status: 303 });
}
