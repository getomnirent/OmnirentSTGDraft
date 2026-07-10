import type { SupabaseClient } from '@supabase/supabase-js';
import { parseISO, max as maxDate, min as minDate } from 'date-fns';
import { buildPropertyAri } from './derive';
import { pushAvailability, pushRestrictions } from './ari';
import { ChannexError } from './client';

// Outbox drain worker (§4.1). Batches ALL pending changes per property into ONE
// restrictions call + ONE availability call. Honors the ~20 ARI/min limit, retries
// 429/5xx with backoff, marks rows sent with the returned task id, and flips the
// listing to sync_error on failure or on 200-with-warnings.

// ~20 ARI calls/min. Each property costs 2 calls → cap properties per tick well under
// the limit. Cron fires every minute (vercel.json).
const MAX_PROPERTIES_PER_TICK = 8;

// Exponential backoff for retryable failures.
function backoffMs(attempts: number): number {
  return Math.min(60_000, 1000 * 2 ** attempts);
}

interface OutboxRow {
  id: string;
  listing_id: string;
  channex_property_id: string | null;
  date_from: string;
  date_to: string;
  attempts: number;
}

export interface DrainResult {
  propertiesProcessed: number;
  rowsSent: number;
  rowsFailed: number;
}

export async function drainOutbox(db: SupabaseClient): Promise<DrainResult> {
  const nowIso = new Date().toISOString();
  const { data: pending } = await db
    .from('ari_outbox')
    .select('id, listing_id, channex_property_id, date_from, date_to, attempts')
    .in('status', ['pending', 'failed'])
    .lte('next_attempt_at', nowIso)
    .not('channex_property_id', 'is', null)
    .order('created_at', { ascending: true });

  const result: DrainResult = { propertiesProcessed: 0, rowsSent: 0, rowsFailed: 0 };
  if (!pending || pending.length === 0) return result;

  // Group by property.
  const byProperty = new Map<string, OutboxRow[]>();
  for (const row of pending as OutboxRow[]) {
    const key = row.channex_property_id!;
    (byProperty.get(key) ?? byProperty.set(key, []).get(key)!).push(row);
  }

  const properties = [...byProperty.keys()].slice(0, MAX_PROPERTIES_PER_TICK);

  for (const propertyId of properties) {
    const rows = byProperty.get(propertyId)!;
    const ids = rows.map((r) => r.id);

    const { data: listing } = await db
      .from('listings')
      .select(
        'id, channex_property_id, channex_room_type_id, channex_rate_plan_id, default_rate_minor, org_id',
      )
      .eq('channex_property_id', propertyId)
      .single();

    if (!listing) {
      await db.from('ari_outbox').update({ status: 'failed', last_error: 'listing not found' }).in('id', ids);
      result.rowsFailed += ids.length;
      continue;
    }

    // Union date window of this property's pending rows; re-derive ARI from DB (last-win).
    const from = rows.map((r) => parseISO(r.date_from)).reduce((a, b) => minDate([a, b]));
    const to = rows.map((r) => parseISO(r.date_to)).reduce((a, b) => maxDate([a, b]));

    await db.from('ari_outbox').update({ status: 'sending' }).in('id', ids);

    try {
      const { availability, restrictions } = await buildPropertyAri(db, listing, from, to);
      // Never mix the two endpoints (§4). Two calls, always.
      const availRes = await pushAvailability(availability);
      const rateRes = await pushRestrictions(restrictions);

      const warnings = [...availRes.warnings, ...rateRes.warnings];
      const taskId = [availRes.taskId, rateRes.taskId].filter(Boolean).join(',') || null;

      if (warnings.length > 0) {
        // 200-with-warnings = rejected values. The call happened, but surface as sync_error.
        await db
          .from('ari_outbox')
          .update({ status: 'failed', channex_task_id: taskId, last_error: warnings.join('; '), sent_at: new Date().toISOString() })
          .in('id', ids);
        await setSyncError(db, listing.id, `ARI warnings: ${warnings.join('; ')}`);
        result.rowsFailed += ids.length;
      } else {
        await db
          .from('ari_outbox')
          .update({ status: 'sent', channex_task_id: taskId, sent_at: new Date().toISOString(), last_error: null })
          .in('id', ids);
        result.rowsSent += ids.length;
      }
    } catch (e) {
      const retryable = e instanceof ChannexError ? e.retryable : true;
      const attempts = Math.max(...rows.map((r) => r.attempts)) + 1;
      const message = e instanceof Error ? e.message : String(e);
      if (retryable) {
        const next = new Date(Date.now() + backoffMs(attempts)).toISOString();
        await db
          .from('ari_outbox')
          .update({ status: 'failed', attempts, next_attempt_at: next, last_error: message })
          .in('id', ids);
      } else {
        await db
          .from('ari_outbox')
          .update({ status: 'failed', attempts, last_error: message })
          .in('id', ids);
        await setSyncError(db, listing.id, message);
      }
      result.rowsFailed += ids.length;
    }

    result.propertiesProcessed += 1;
  }

  return result;
}

async function setSyncError(db: SupabaseClient, listingId: string, error: string) {
  await db
    .from('listings')
    .update({ state: 'sync_error', last_sync_error: error, last_sync_at: new Date().toISOString() })
    .eq('id', listingId);
  await db.from('audit_log').insert({
    actor_kind: 'worker',
    entity: 'listing',
    entity_id: listingId,
    action: 'state_change',
    diff: { to: 'sync_error', error },
  });
  // Sync-error email to owner is enqueued by the API layer / a notification hook (§13).
}
