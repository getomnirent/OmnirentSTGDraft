import type { SupabaseClient } from '@supabase/supabase-js';

// Audit log helper (§3.5). Every write goes through here or through the DB functions
// that write audit rows inline. Prefer inline (transactional) writes for domain mutations;
// this is for API-layer events (state changes, connection actions, admin ops).

export type ActorKind = 'user' | 'admin' | 'system' | 'webhook' | 'worker';

export async function writeAudit(
  db: SupabaseClient,
  entry: {
    orgId?: string | null;
    actorId?: string | null;
    actorKind: ActorKind;
    entity: string;
    entityId?: string | null;
    action: string;
    diff?: unknown;
  },
): Promise<void> {
  await db.from('audit_log').insert({
    org_id: entry.orgId ?? null,
    actor_id: entry.actorId ?? null,
    actor_kind: entry.actorKind,
    entity: entry.entity,
    entity_id: entry.entityId ?? null,
    action: entry.action,
    diff: entry.diff ?? null,
  });
}
