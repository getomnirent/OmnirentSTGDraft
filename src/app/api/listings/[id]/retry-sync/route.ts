import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fullSync } from '@/lib/channex/sync';

export const runtime = 'nodejs';

// Recover from sync_error via a full sync (§4.2) — 500 days in exactly 2 calls. Also the
// action behind the Admin Console "retry sync" button (Module 6). Never runs on a timer.
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.orgId && !session?.isAdmin)
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();

  // Non-admins may only retry their own listings.
  if (!session.isAdmin) {
    const rls = createClient();
    const { data: owned } = await rls.from('listings').select('id').eq('id', params.id).maybeSingle();
    if (!owned) return NextResponse.json({ error: 'not found' }, { status: 404 });
  }

  const { data: listing } = await admin
    .from('listings')
    .select('id, channex_property_id, channex_room_type_id, channex_rate_plan_id, default_rate_minor, state')
    .eq('id', params.id)
    .single();
  if (!listing) return NextResponse.json({ error: 'not found' }, { status: 404 });

  try {
    const result = await fullSync(admin, listing);
    const nextState = result.ok ? 'connected' : 'sync_error';
    await admin
      .from('listings')
      .update({
        state: nextState,
        last_sync_at: new Date().toISOString(),
        last_sync_error: result.ok ? null : result.warnings.join('; '),
      })
      .eq('id', params.id);
    await admin.from('audit_log').insert({
      actor_id: session.userId,
      actor_kind: session.isAdmin ? 'admin' : 'user',
      entity: 'listing',
      entity_id: params.id,
      action: 'retry_sync',
      diff: { ok: result.ok, taskIds: result.taskIds },
    });
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
