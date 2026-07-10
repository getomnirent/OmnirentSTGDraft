import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { disconnectListing } from '@/lib/domain/connection';

export const runtime = 'nodejs';

// Explicit disconnect (§7.4). Reservations untouched; no Channex property deletion.
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.orgId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const rls = createClient();
  const { data: owned } = await rls.from('listings').select('id').eq('id', params.id).maybeSingle();
  if (!owned) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const admin = createAdminClient();
  const result = await disconnectListing(admin, params.id);
  return NextResponse.json(result);
}
