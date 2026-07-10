import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';
import { calendarOpSchema } from '@/lib/api/validation';

export const runtime = 'nodejs';

// Calendar mutations (§8.3): set price / block / clear over a date range. Each op writes
// the domain change AND the ari_outbox row in ONE transaction via a DB function. This
// route NEVER calls Channex — the outbox worker batches the push (§4.1).
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.orgId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const parsed = calendarOpSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 422 });
  const b = parsed.data;
  const db = createClient();

  let error;
  if (b.op === 'set_price') {
    ({ error } = await db.rpc('apply_rate_override', {
      p_listing: b.listingId,
      p_from: b.dateFrom,
      p_to: b.dateTo,
      p_rate_minor: b.rateMinor!,
      p_actor: session.userId,
    }));
  } else if (b.op === 'block') {
    ({ error } = await db.rpc('apply_block', {
      p_listing: b.listingId,
      p_from: b.dateFrom,
      p_to: b.dateTo,
      p_reason: b.reason ?? null,
      p_actor: session.userId,
    }));
  } else {
    ({ error } = await db.rpc('clear_range', {
      p_listing: b.listingId,
      p_from: b.dateFrom,
      p_to: b.dateTo,
      p_actor: session.userId,
    }));
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
