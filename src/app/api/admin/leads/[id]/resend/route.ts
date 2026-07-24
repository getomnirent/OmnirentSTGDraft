import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/api/session';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendSetPasswordEmail } from '@/lib/email';
import { env } from '@/lib/env';

export const runtime = 'nodejs';

// Resend the activation / set-password email (§5 edge case: email not received).
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await requireAdmin();
  } catch (r) {
    return r as Response;
  }
  const db = createAdminClient();
  const { data: lead } = await db.from('leads').select('email').eq('id', params.id).single();
  if (!lead) return NextResponse.json({ error: 'lead not found' }, { status: 404 });

  const { data: link, error } = await db.auth.admin.generateLink({
    type: 'invite',
    email: lead.email,
    options: { redirectTo: `${env.appUrl()}/auth/set-password` },
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await sendSetPasswordEmail(lead.email, link.properties?.action_link ?? env.appUrl());
  // Return the freshly-generated link so the admin can copy + send it directly. Generating a
  // new link invalidates the previous one; this one is consumed when the client sets a password.
  return NextResponse.json({ ok: true, inviteLink: link.properties?.action_link ?? null });
}
