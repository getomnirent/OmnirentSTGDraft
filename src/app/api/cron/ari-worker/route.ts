import { NextRequest, NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/api/cron-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { drainOutbox } from '@/lib/channex/outbox-worker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Drains the ARI outbox (§4.1). Fires every minute (vercel.json). This is the ONE and
// only path from UI actions to Channex ARI — never call Channex from a save handler.
export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const db = createAdminClient();
  const result = await drainOutbox(db);
  return NextResponse.json(result);
}
