import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ingestRevisions } from '@/lib/channex/ingest';
import { env } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Channex booking webhook. The webhook is a TRIGGER ONLY (§5) — we do NOT treat its
// payload as truth. On any trigger we pull and process the revisions feed (feed + ack).
// The 3-minute safety-net poll covers missed/unreliable webhooks.
export async function POST(req: NextRequest) {
  // Optional shared-secret check (Webhook Collection). Skipped if unset in staging.
  const secret = env.channexWebhookSecret();
  if (secret) {
    const provided = req.headers.get('x-channex-signature') ?? req.headers.get('authorization');
    if (provided !== secret && provided !== `Bearer ${secret}`) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
  }

  const db = createAdminClient();
  const result = await ingestRevisions(db);
  return NextResponse.json({ ok: true, ...result });
}
