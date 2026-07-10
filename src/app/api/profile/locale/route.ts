import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

// Persist the user's language choice per user (§12).
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false }, { status: 200 }); // signed-out: no-op
  const { locale } = (await req.json()) as { locale?: string };
  if (locale !== 'en' && locale !== 'ar') {
    return NextResponse.json({ error: 'invalid locale' }, { status: 422 });
  }
  const db = createClient();
  await db.from('profiles').update({ locale }).eq('id', session.userId);
  return NextResponse.json({ ok: true });
}
