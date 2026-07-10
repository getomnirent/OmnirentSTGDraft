import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

// Cancel a reservation locally (§9.4). NEVER writes back to Channex/OTA. For manual
// reservations this frees the dates and enqueues an availability-open push. For synced
// reservations, cancellation normally arrives via the OTA extranet → webhook; a local
// cancel here is still local-only.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.orgId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const db = createClient();
  // Ownership is enforced by RLS on the underlying select inside the function context;
  // verify the reservation is visible to this user first.
  const { data: res } = await db
    .from('reservations')
    .select('id')
    .eq('id', params.id)
    .maybeSingle();
  if (!res) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const { error } = await db.rpc('cancel_reservation', {
    p_res: params.id,
    p_actor: session.userId,
    p_actor_kind: 'user',
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
