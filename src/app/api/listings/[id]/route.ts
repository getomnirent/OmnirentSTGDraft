import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';
import { canTransition, isReady, type ListingState } from '@/lib/domain/listing-state';

export const runtime = 'nodejs';

// Column allow-list for edits — maps camelCase body → snake_case column.
const EDITABLE: Record<string, string> = {
  internalTitle: 'internal_title',
  guestTitle: 'guest_title',
  description: 'description',
  houseRules: 'house_rules',
  street: 'street',
  city: 'city',
  country: 'country',
  zipCode: 'zip_code',
  latitude: 'latitude',
  longitude: 'longitude',
  contactEmail: 'contact_email',
  contactPhone: 'contact_phone',
  currency: 'currency',
  maxAdults: 'max_adults',
  maxChildren: 'max_children',
  bedsSummary: 'beds_summary',
  defaultRateMinor: 'default_rate_minor',
  checkinTime: 'checkin_time',
  checkoutTime: 'checkout_time',
  houseRulesText: 'house_rules',
  hasExistingBookings: 'has_existing_bookings', // §6.2 — drives connection-time backfill
};

// PATCH: edit a listing and recompute the draft⇄ready state from field completeness (§6.3).
// State only moves between draft and ready here; connection transitions are Module 3.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.orgId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = (await req.json()) as Record<string, unknown>;
  const db = createClient();

  const patch: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(EDITABLE)) {
    if (k in body) patch[col] = body[k];
  }

  const { data: current } = await db.from('listings').select('*').eq('id', params.id).maybeSingle();
  if (!current) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const merged = { ...current, ...patch };
  // Only auto-toggle between draft and ready; never disturb connected/connecting/etc.
  if (current.state === 'draft' || current.state === 'ready') {
    const desired: ListingState = isReady(merged) ? 'ready' : 'draft';
    if (desired !== current.state && canTransition(current.state, desired)) {
      patch.state = desired;
    }
  }

  const { error } = await db.from('listings').update(patch).eq('id', params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from('audit_log').insert({
    org_id: session.orgId,
    actor_id: session.userId,
    actor_kind: 'user',
    entity: 'listing',
    entity_id: params.id,
    action: 'update',
    diff: patch,
  });
  return NextResponse.json({ ok: true, state: patch.state ?? current.state });
}

// DELETE: archive (soft delete). A connected listing must be disconnected first (§6.2).
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.orgId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const db = createClient();

  const { data: current } = await db.from('listings').select('state').eq('id', params.id).maybeSingle();
  if (!current) return NextResponse.json({ error: 'not found' }, { status: 404 });
  if (['connected', 'connecting', 'sync_error'].includes(current.state)) {
    return NextResponse.json({ error: 'disconnect the listing before archiving' }, { status: 409 });
  }

  const { error } = await db
    .from('listings')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from('audit_log').insert({
    org_id: session.orgId,
    actor_id: session.userId,
    actor_kind: 'user',
    entity: 'listing',
    entity_id: params.id,
    action: 'archive',
  });
  return NextResponse.json({ ok: true });
}
