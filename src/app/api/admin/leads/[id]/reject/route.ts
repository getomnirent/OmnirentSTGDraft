import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/api/session';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

// Reject a lead → soft-delete with reason (§5 edge cases).
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await requireAdmin();
  } catch (r) {
    return r as Response;
  }
  const { reason } = (await req.json().catch(() => ({}))) as { reason?: string };
  const db = createAdminClient();
  const { error } = await db
    .from('leads')
    .update({ status: 'rejected', reject_reason: reason ?? null, deleted_at: new Date().toISOString() })
    .eq('id', params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from('audit_log').insert({
    actor_kind: 'admin',
    entity: 'lead',
    entity_id: params.id,
    action: 'reject',
    diff: { reason },
  });
  return NextResponse.json({ ok: true });
}
