import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { connectSchema } from '@/lib/api/validation';
import { connectListing } from '@/lib/domain/connection';

export const runtime = 'nodejs';

// Connect a listing to Booking.com and/or Airbnb (§7.1). Ownership verified via the RLS
// client, then the connection service runs with the service role (it provisions Channex
// entities and writes system audit/state rows that bypass tenant policies).
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.orgId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const parsed = connectSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 422 });

  const rls = createClient();
  const { data: owned } = await rls.from('listings').select('id').eq('id', params.id).maybeSingle();
  if (!owned) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const admin = createAdminClient();
  try {
    const result = await connectListing(admin, params.id, parsed.data.channels);
    const status = result.state === 'sync_error' ? 502 : 200;
    return NextResponse.json(result, { status });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 400 },
    );
  }
}
