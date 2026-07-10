import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { leadSchema } from '@/lib/api/validation';

export const runtime = 'nodejs';

// Public signup form → creates a Lead (§5.1). No account, no password. Duplicate emails
// are deduped (surfaced in admin) rather than erroring, so partners don't see a leak.
export async function POST(req: NextRequest) {
  const parsed = leadSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 422 });
  const b = parsed.data;
  const db = createAdminClient();

  const { data: existing } = await db
    .from('leads')
    .select('id')
    .eq('email', b.email.toLowerCase())
    .is('deleted_at', null)
    .maybeSingle();

  if (existing) {
    // Idempotent from the applicant's perspective; admin sees the dedupe.
    return NextResponse.json({ ok: true, deduped: true });
  }

  const { error } = await db.from('leads').insert({
    name: b.name,
    email: b.email.toLowerCase(),
    phone: b.phone ?? null,
    company_name: b.companyName ?? null,
    approx_unit_count: b.approxUnitCount ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true }, { status: 201 });
}
