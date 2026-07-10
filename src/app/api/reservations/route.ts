import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';
import { manualReservationSchema } from '@/lib/api/validation';
import { captureFxRate } from '@/lib/domain/fx';

export const runtime = 'nodejs';

// Manual reservation creation (§9.2). Row-locked + overlap-safe via the DB function;
// FX captured at booking time (§9.3). Availability push is enqueued inside the function.
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.orgId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const parsed = manualReservationSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 422 });
  }
  const body = parsed.data;
  const db = createClient();

  // Skip the FX network call in local/offline mode; capture it for real backends.
  const fx =
    process.env.DEV_MOCK === '1' ? null : await captureFxRate(body.currency).catch(() => null);

  const { data, error } = await db.rpc('create_manual_reservation', {
    p_org: session.orgId,
    p_listing: body.listingId,
    p_source: body.source,
    p_checkin: body.checkin,
    p_checkout: body.checkout,
    p_guest_name: body.guestName,
    p_guest_email: body.guestEmail ?? null,
    p_guest_phone: body.guestPhone ?? null,
    p_currency: body.currency,
    p_amount_minor: body.amountMinor ?? null,
    p_fx_rate: fx?.rate ?? null,
    p_fx_at: fx?.capturedAt ?? null,
    p_notes: body.notes ?? null,
    p_actor: session.userId,
  });

  if (error) {
    // Exclusion-constraint violation = double-book attempt (§8.4).
    const status = error.message.includes('reservations_no_overlap') ? 409 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  // Persist B2B capture-only fields if provided.
  if (body.b2bTaxId || body.b2bAddress || body.b2bCompanyName) {
    await db
      .from('reservations')
      .update({
        b2b_tax_id: body.b2bTaxId ?? null,
        b2b_address: body.b2bAddress ?? null,
        b2b_company_name: body.b2bCompanyName ?? null,
      })
      .eq('id', data);
  }

  return NextResponse.json({ id: data }, { status: 201 });
}
