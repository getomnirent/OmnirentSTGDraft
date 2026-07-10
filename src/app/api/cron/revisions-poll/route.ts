import { NextRequest, NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/api/cron-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { ingestRevisions } from '@/lib/channex/ingest';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Safety-net poll of the booking_revisions feed (§5), independent of webhooks. Runs every
// few minutes regardless of whether a webhook fired.
export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const db = createAdminClient();
  const result = await ingestRevisions(db);
  return NextResponse.json(result);
}
