import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/api/session';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendPasswordResetEmail } from '@/lib/email';
import { env } from '@/lib/env';

export const runtime = 'nodejs';

// Admin-only password reset (§5 / Module 6.2). This is the ENTIRE password-reset story of
// the MVP — there is no self-serve "forgot password" UI. Triggers a fresh set-password
// email (Supabase recovery link) delivered via Resend.
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await requireAdmin();
  } catch (r) {
    return r as Response;
  }
  const db = createAdminClient();

  const { data: profile } = await db.from('profiles').select('id, org_id').eq('id', params.id).single();
  if (!profile) return NextResponse.json({ error: 'user not found' }, { status: 404 });

  const { data: userData } = await db.auth.admin.getUserById(params.id);
  const email = userData?.user?.email;
  if (!email) return NextResponse.json({ error: 'user has no email' }, { status: 400 });

  const { data: link, error } = await db.auth.admin.generateLink({
    type: 'recovery',
    email,
    options: { redirectTo: `${env.appUrl()}/auth/set-password` },
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await sendPasswordResetEmail(email, link.properties?.action_link ?? env.appUrl());

  await db.from('audit_log').insert({
    org_id: profile.org_id,
    actor_kind: 'admin',
    entity: 'user',
    entity_id: params.id,
    action: 'reset_password',
  });
  return NextResponse.json({ ok: true });
}
