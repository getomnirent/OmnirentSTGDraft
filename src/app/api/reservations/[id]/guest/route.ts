import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';
import { editGuestSchema } from '@/lib/api/validation';

export const runtime = 'nodejs';

// Edit guest details on any reservation regardless of source (§9.4). Guest data arrives
// incomplete from OTAs (esp. Airbnb); this lets the PM fill/correct it later.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.orgId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const parsed = editGuestSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 422 });
  const b = parsed.data;

  const db = createClient();
  const { error } = await db
    .from('reservations')
    .update({
      guest_name: b.guestName ?? undefined,
      guest_email: b.guestEmail ?? undefined,
      guest_phone: b.guestPhone ?? undefined,
      b2b_tax_id: b.b2bTaxId ?? undefined,
      b2b_address: b.b2bAddress ?? undefined,
      b2b_company_name: b.b2bCompanyName ?? undefined,
    })
    .eq('id', params.id); // RLS scopes to the caller's org

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from('audit_log').insert({
    org_id: session.orgId,
    actor_id: session.userId,
    actor_kind: 'user',
    entity: 'reservation',
    entity_id: params.id,
    action: 'edit_guest',
  });

  return NextResponse.json({ ok: true });
}
