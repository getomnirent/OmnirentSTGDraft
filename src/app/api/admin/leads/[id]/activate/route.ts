import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/api/session';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendSetPasswordEmail } from '@/lib/email';
import { env } from '@/lib/env';

export const runtime = 'nodejs';

// Activate a lead (§5.3 / Module 6): create Organization + Owner user, trigger a
// set-password email (Supabase invite link, delivered via Resend). Session-continuation
// happens when the user follows the link and sets their password.
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await requireAdmin();
  } catch (r) {
    return r as Response;
  }

  const db = createAdminClient();
  const { data: lead } = await db.from('leads').select('*').eq('id', params.id).single();
  if (!lead) return NextResponse.json({ error: 'lead not found' }, { status: 404 });
  if (lead.status === 'activated') {
    return NextResponse.json({ error: 'already activated' }, { status: 409 });
  }

  // 1) Organization.
  const { data: org, error: orgErr } = await db
    .from('organizations')
    .insert({ name: lead.company_name || lead.name, reply_to_email: lead.email })
    .select('id')
    .single();
  if (orgErr || !org) return NextResponse.json({ error: orgErr?.message }, { status: 400 });

  // 2) Owner auth user + set-password link.
  const { data: linkData, error: linkErr } = await db.auth.admin.generateLink({
    type: 'invite',
    email: lead.email,
    options: { redirectTo: `${env.appUrl()}/auth/set-password` },
  });
  if (linkErr || !linkData?.user) {
    return NextResponse.json({ error: linkErr?.message ?? 'invite failed' }, { status: 400 });
  }

  // 3) Profile → owner role, bound to the org.
  await db.from('profiles').upsert({
    id: linkData.user.id,
    org_id: org.id,
    role: 'owner',
    full_name: lead.name,
    phone: lead.phone,
  });

  // 4) Mark lead activated.
  await db
    .from('leads')
    .update({ status: 'activated', activated_org_id: org.id })
    .eq('id', params.id);

  // 5) Set-password email via Resend (§13).
  await sendSetPasswordEmail(lead.email, linkData.properties?.action_link ?? env.appUrl());

  await db.from('audit_log').insert({
    org_id: org.id,
    actor_kind: 'admin',
    entity: 'lead',
    entity_id: params.id,
    action: 'activate',
  });

  // Return the invite link so the admin can copy it and send it to the client directly
  // (email delivery is best-effort above; the copyable link is the reliable path). The token
  // is single-use — consumed when the client sets their password, so the link then expires.
  return NextResponse.json({
    ok: true,
    orgId: org.id,
    inviteLink: linkData.properties?.action_link ?? null,
  });
}
