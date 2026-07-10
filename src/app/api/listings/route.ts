import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/api/session';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic'; // reads auth cookies — never prerender

// GET: the caller's listings (RLS-scoped). POST: create a draft listing (Module 2).
// Listings are free and unlimited — no quota, no gate on creation (§6).
export async function GET() {
  const session = await getSession();
  if (!session?.orgId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const db = createClient();
  const { data } = await db
    .from('listings')
    .select('*')
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  return NextResponse.json({ listings: data ?? [] });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.orgId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  const db = createClient();
  const { data, error } = await db
    .from('listings')
    .insert({
      org_id: session.orgId,
      internal_title: (body.internalTitle as string) || 'Untitled listing',
      currency: (body.currency as string) || 'EGP', // never hardcode elsewhere; GBP for staging
      state: 'draft',
    })
    .select('id')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await db.from('audit_log').insert({
    org_id: session.orgId,
    actor_id: session.userId,
    actor_kind: 'user',
    entity: 'listing',
    entity_id: data.id,
    action: 'create',
  });
  return NextResponse.json({ id: data.id }, { status: 201 });
}
