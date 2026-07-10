import type { SupabaseClient } from '@supabase/supabase-js';
import { ackRevision, fetchRevisionsFeed, type BookingRevision } from './revisions';
import { captureFxRate } from '@/lib/domain/fx';

// Revisions ingestion (§5): feed → dedupe by revision id → upsert by unique_id → ack.
// Idempotent throughout. Ack only AFTER the local commit — a crash between commit and
// ack yields a duplicate feed item which dedupe absorbs.

function sourceFromUniqueId(uniqueId: string, otaName?: string): string {
  const s = (otaName || uniqueId).toLowerCase();
  if (s.includes('bdc') || s.includes('booking')) return 'booking_com';
  if (s.includes('abb') || s.includes('airbnb')) return 'airbnb';
  return 'booking_com';
}

function amountToMinor(amount?: string): number | null {
  if (!amount) return null;
  const n = Number.parseFloat(amount);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

function datesOf(rev: BookingRevision): { checkin: string | null; checkout: string | null } {
  const room = rev.rooms?.[0];
  return {
    checkin: rev.arrival_date ?? room?.checkin_date ?? null,
    checkout: rev.departure_date ?? room?.checkout_date ?? null,
  };
}

export interface IngestResult {
  fetched: number;
  processed: number;
  acked: number;
  errors: Array<{ id: string; message: string }>;
}

export async function ingestRevisions(db: SupabaseClient): Promise<IngestResult> {
  const feed = await fetchRevisionsFeed();
  const result: IngestResult = { fetched: feed.length, processed: 0, acked: 0, errors: [] };

  for (const rev of feed) {
    try {
      // Dedupe on revision id (idempotency key). If we already acked it, skip entirely.
      const { data: existing } = await db
        .from('booking_revisions')
        .select('id, acked_at')
        .eq('id', rev.id)
        .maybeSingle();

      if (existing?.acked_at) {
        // Already fully handled; ack again defensively in case the prior ack was lost.
        await ackRevision(rev.id);
        result.acked += 1;
        continue;
      }

      // Record the raw revision (idempotent insert).
      if (!existing) {
        await db.from('booking_revisions').insert({
          id: rev.id,
          unique_id: rev.unique_id,
          status: rev.status,
          raw: rev as unknown as Record<string, unknown>,
        });
      }

      const { checkin, checkout } = datesOf(rev);
      if (!rev.property_id || !checkin || !checkout) {
        throw new Error('revision missing property_id or dates');
      }

      // Capture FX at ingest time for the booking currency (store, don't display — §9.3).
      const currency = (rev.currency || 'EGP').toUpperCase();
      const fx = await captureFxRate(currency).catch(() => null);

      const cust = rev.customer ?? {};
      const guestName = [cust.name, cust.surname].filter(Boolean).join(' ').trim() || null;

      const { data: resId, error } = await db.rpc('upsert_synced_reservation', {
        p_unique_id: rev.unique_id,
        p_property_id: rev.property_id,
        p_source: sourceFromUniqueId(rev.unique_id, rev.ota_name),
        p_new_status: rev.status,
        p_checkin: checkin,
        p_checkout: checkout,
        p_guest_name: guestName,
        p_guest_email: cust.mail ?? null,
        p_guest_phone: cust.phone ?? null,
        p_currency: currency,
        p_amount_minor: amountToMinor(rev.amount),
        p_fx_rate: fx?.rate ?? null,
        p_fx_at: fx?.capturedAt ?? null,
        p_payment_collect: rev.payment_collect ?? null,
        p_ota_commission: rev.ota_commission ? Number.parseFloat(rev.ota_commission) : null,
      });
      if (error) throw new Error(error.message);

      // Mark processed AFTER the domain commit, BEFORE ack.
      await db
        .from('booking_revisions')
        .update({ processed_at: new Date().toISOString() })
        .eq('id', rev.id);
      result.processed += 1;

      // Ack only after successful local commit (§5).
      await ackRevision(rev.id);
      await db
        .from('booking_revisions')
        .update({ acked_at: new Date().toISOString() })
        .eq('id', rev.id);
      result.acked += 1;

      // Surface reservation id in the audit is handled inside the RPC.
      void resId;
    } catch (e) {
      result.errors.push({ id: rev.id, message: e instanceof Error ? e.message : String(e) });
      // Do not ack — the revision will be re-served (30 min window) and retried next poll.
    }
  }

  return result;
}
