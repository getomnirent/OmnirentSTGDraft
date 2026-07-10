import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/api/session';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic'; // reads auth cookies — never prerender

// Connection health (§Module 6.3): every listing across all orgs — connection state,
// last sync, last error, conflict flags. Read-only; "retry sync" is a separate action.
export async function GET() {
  try {
    await requireAdmin();
  } catch (r) {
    return r as Response;
  }
  const db = createAdminClient();

  const { data: listings } = await db
    .from('listings')
    .select('id, org_id, internal_title, state, last_sync_at, last_sync_error, organizations(name)')
    .is('deleted_at', null)
    .order('state');

  const { data: conflicts } = await db
    .from('blocks')
    .select('listing_id')
    .eq('conflicted', true)
    .is('deleted_at', null);

  const conflictByListing = new Set((conflicts ?? []).map((c) => c.listing_id));

  return NextResponse.json({
    listings: (listings ?? []).map((l) => ({
      ...l,
      hasConflict: conflictByListing.has(l.id),
    })),
  });
}
